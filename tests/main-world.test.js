"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { projectRoot } = require("./helpers/fake-dom.js");

const source = fs.readFileSync(path.join(projectRoot, "main-world.js"), "utf8");

function createHarness() {
  class FakeMediaElement {
    constructor() {
      this.playCalls = 0;
      this.nextPlayResult = undefined;
    }

    play() {
      this.playCalls += 1;
      return this.nextPlayResult;
    }
  }

  const sandbox = { HTMLMediaElement: FakeMediaElement };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "main-world.js" });
  return { FakeMediaElement, sandbox };
}

test("patches play() to mark rejections handled and returns the original promise", async () => {
  const { FakeMediaElement } = createHarness();
  const element = new FakeMediaElement();
  const error = new Error("The play() request was interrupted by a call to pause().");
  let reject;
  const promise = new Promise((_, rejectPromise) => {
    reject = rejectPromise;
  });
  element.nextPlayResult = promise;

  const result = element.play();
  assert.equal(result, promise);
  assert.equal(element.playCalls, 1);

  reject(error);
  let caught = null;
  try {
    await result;
  } catch (err) {
    caught = err;
  }
  assert.equal(caught, error);
});

test("silences an unhandled play rejection when the caller does not catch it", async () => {
  const { FakeMediaElement } = createHarness();
  const element = new FakeMediaElement();
  let reject;
  const promise = new Promise((_, rejectPromise) => {
    reject = rejectPromise;
  });
  element.nextPlayResult = promise;

  element.play();
  reject(new Error("The play() request was interrupted by a call to pause()."));
  await new Promise((resolve) => setImmediate(resolve));
});

test("does not double-wrap play() when injected twice", () => {
  const { FakeMediaElement, sandbox } = createHarness();
  const first = FakeMediaElement.prototype.play;

  vm.runInContext(source, sandbox, { filename: "main-world.js" });
  assert.equal(FakeMediaElement.prototype.play, first);
});

test("returns non-promise play results unchanged", () => {
  const { FakeMediaElement } = createHarness();
  const element = new FakeMediaElement();

  element.nextPlayResult = undefined;
  assert.equal(element.play(), undefined);

  element.nextPlayResult = "sentinel";
  assert.equal(element.play(), "sentinel");
});

test("handles missing HTMLMediaElement and non-function play()", () => {
  assert.doesNotThrow(() => {
    vm.runInNewContext(source, {});
  });

  assert.doesNotThrow(() => {
    const sandbox = { HTMLMediaElement: function HTMLMediaElement() {} };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: "main-world.js" });
  });
});
