"""Run on the owner's Mac after reviewing the exact production revision."""
from pathlib import Path
import argparse
import subprocess as sp
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from portal_approval import NAMESPACE, SHA, check, git, message, proposal, tag

URL = "https://github.com/zeljkobar/knjigovodstvoonline.git"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("revision", help="Puna Git oznaka pregledane verzije")
    parser.add_argument("--key", type=Path, default=Path.home()/".ssh/summa_odobrenje")
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[3]
    revision = args.revision
    check(SHA.fullmatch(revision))
    check(git(repo, "rev-parse", "HEAD").decode().strip() == revision)
    check(git(repo, "ls-remote", URL, "refs/heads/main").split()[0].decode() == revision)
    tree = {}
    for line in git(repo, "ls-tree", "-rz", revision).split(b"\0"):
        if not line:
            continue
        meta, name = line.split(b"\t", 1)
        mode, kind, oid = meta.split()
        check(mode in (b"100644", b"100755") and kind == b"blob")
        tree[name.decode()] = oid.decode()
    data = proposal(repo, revision, tree)
    print("SUMMA | Knjigovodstvo | Produkcija", revision)
    print("Posljednja migracija", sorted(data["sql"])[-1])
    print("Odobrenje omogućava objavu ovog commita zajedno sa migracijama.")
    check(input("Poslije pregleda za potvrdu unesite prvih 12 znakova commita > ").strip() == revision[:12])
    sig = sp.run(["/usr/bin/ssh-keygen", "-Y", "sign", "-n", NAMESPACE, "-f", str(args.key)],
                 input=message(data), stdout=sp.PIPE, check=True).stdout
    name = tag(revision)
    git(repo, "tag", "--no-sign", "-a", name, revision, "--cleanup=verbatim", "-F", "-", data=sig)
    sp.run(["git", "push", URL, "refs/tags/"+name], cwd=repo, check=True)
    print("Odobrenje je poslato. Deploy se pokreće iz panela.")


if __name__ == "__main__":
    main()
