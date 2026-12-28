"""Public, detached approvals. Neither Git nor the web app holds the signing key."""
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess as sp

from rules import K, locked

NAMESPACE = "summa-knjigovodstvo-production-v1"
MIGRATION = re.compile(r"prisma/migrations/([0-9]{14}_[a-z0-9_]{1,140})/migration\.sql")
SHA = re.compile(r"[a-f0-9]{40}")
SCHEMA = "prisma/schema.prisma"
SIGNERS = Path(__file__).resolve().with_name("allowed_signers")


def check(condition):
    if not condition:
        raise ValueError("invalid release authorization")


def git(repo, *args, data=None):
    return sp.run(["git", *args], cwd=repo, input=data, stdout=sp.PIPE,
                  stderr=sp.PIPE, check=True, timeout=120).stdout


def blob(raw):
    return hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()


def protected(tree):
    return {name: oid for name, oid in tree.items() if locked(K, name)}


def migrations(files):
    return sorted(k for k in files if MIGRATION.fullmatch(k))


def proposal(repo, revision, tree):
    check(SHA.fullmatch(revision))
    files = protected(tree)
    keys = migrations(files)
    check(keys and SCHEMA in files)
    # Batch reads avoid filters, export substitutions and working-tree files.
    raw = git(repo, "cat-file", "--batch", data=b"".join((files[k]+"\n").encode() for k in keys))
    sql = {}
    for k in keys:
        header, raw = raw.split(b"\n", 1)
        oid, kind, length = header.split()
        n = int(length)
        check(kind == b"blob" and oid.decode() == files[k] and raw[n:n+1] == b"\n")
        sql[k] = base64.b64encode(raw[:n]).decode()
        raw = raw[n+1:]
    check(not raw)
    return dict(revision=revision, files=files, sql=sql)


def contents(data):
    files = data["files"]
    check(SHA.fullmatch(data["revision"]) and SCHEMA in files and files == protected(files))
    check(all(SHA.fullmatch(h) for h in files.values()))
    check(migrations(files) and migrations(files) == sorted(data["sql"]))
    result = {}
    for key, text in sorted(data["sql"].items()):
        raw = base64.b64decode(text, validate=True)
        check(blob(raw) == files[key])
        result[MIGRATION.fullmatch(key)[1]] = raw
    return result


def message(data):
    body = dict(namespace=NAMESPACE, revision=data["revision"], files=data["files"],
                checksums={k: hashlib.sha256(v).hexdigest() for k, v in contents(data).items()})
    return (json.dumps(body, sort_keys=True, separators=(",", ":")) + "\n").encode()


def verify(data, revision, baseline, signers=SIGNERS):
    check(revision == data["revision"] and baseline and SCHEMA in baseline)
    files = data["files"]
    previous = migrations(baseline)
    check(previous and migrations(files)[:len(previous)] == previous)
    check(all(files[k] == baseline[k] for k in previous))
    sql = contents(data)
    if files != baseline:
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            sig = Path(temp)/"approval"
            sig.write_text(data["signature"], encoding="ascii")
            sp.run(["/usr/bin/ssh-keygen", "-Y", "verify", "-f", str(signers),
                    "-I", "owner", "-n", NAMESPACE, "-s", str(sig)],
                   input=message(data), check=True, timeout=15, capture_output=True)
    return sql


def tag(revision):
    check(SHA.fullmatch(revision))
    return "summa-approved-" + revision


def fetch_approval(repo, revision, url, tree, baseline):
    data = proposal(repo, revision, tree)
    if data["files"] != baseline:
        name = "refs/tags/" + tag(revision)
        git(repo, "fetch", "--no-tags", "--depth=1", url, name+":"+name)
        check(git(repo, "rev-parse", name+"^{commit}").decode().strip() == revision)
        data["signature"] = git(repo, "cat-file", "tag", name).split(b"\n\n", 1)[1].decode("ascii")
    verify(data, revision, baseline)
    return data
