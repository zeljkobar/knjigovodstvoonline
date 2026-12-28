/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const test = require("node:test");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("KUF ne šalje račun na F9 dok je otvoren pomoćni prozor", (t) => {
  let submissions = 0;
  let modal = false;
  let keydown;
  const form = {
    contains: () => true,
    addEventListener: (_, listener) => { keydown = listener; },
    requestSubmit: () => { submissions++; }
  };
  class Field {
    closest(selector) { return this.dialog && selector.includes("dialog") ? {} : null; }
  }
  const target = new Field();
  global.Element = Field;
  global.document = {
    getElementById: () => form,
    querySelector: selector => modal && selector.includes("dialog[open]") ? {} : null,
    addEventListener() {}
  };
  t.after(() => {
    delete global.Element;
    delete global.document;
  });
  const load = sourceLoader({ react: { useEffect: effect => effect() } });
  load("src/components/KufEntryFormShortcuts.tsx").KufEntryFormShortcuts({ formId: "kuf" });
  const press = (props = {}) => keydown({ target, key: "F9", preventDefault() {}, ...props });
  target.dialog = true;
  press();
  press({ key: "Enter" });
  target.dialog = false;
  modal = true;
  press();
  modal = false;
  press({ repeat: true });
  press({ isComposing: true });
  press({ defaultPrevented: true });
  press({ ctrlKey: true });
  assert.equal(submissions, 0);
  press();
  assert.equal(submissions, 1);
});
