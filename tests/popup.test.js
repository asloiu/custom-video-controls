"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createFakeChrome,
  createFakeTimers,
  createPopupDocument,
  createPopupContext,
  flushPromises,
} = require("./helpers/fake-dom.js");

function formatSeconds(seconds) {
  return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
}

function formatFrames(frames) {
  return `${frames} ${frames === 1 ? "frame" : "frames"}`;
}

function backDetail(seconds, frames = 1) {
  return `Back ${formatSeconds(seconds)} playing · ${formatFrames(frames)} paused`;
}

function forwardDetail(seconds, frames = 1) {
  return `Forward ${formatSeconds(seconds)} playing · ${formatFrames(frames)} paused`;
}

function intervalHelp(seconds) {
  return `J and L seek by ${formatSeconds(seconds)} while playing, or step frames while paused. The same interval is available on the video bar.`;
}

function createPopupHarness({ store = {}, failGet = false, failSet = false } = {}) {
  const document = createPopupDocument();
  const fakeChrome = createFakeChrome(store);
  if (failGet) fakeChrome.failNextGet();
  if (failSet) fakeChrome.failNextSet();
  const timers = createFakeTimers();
  const sandbox = createPopupContext({ document, chrome: fakeChrome.chrome, timers });

  return {
    document,
    elements: document.elements,
    fakeChrome,
    timers,
    sandbox,
  };
}

test("loads the default 5-second interval when storage is empty", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const select = harness.elements["seek-interval"];
  assert.equal(select.value, "5");
  assert.equal(select.disabled, false);
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(5));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(5));
  assert.equal(harness.elements.status.textContent, "");
  assert.equal(harness.elements.status.classList.contains("is-visible"), false);
});

test("loads a stored interval and updates shortcut details", async () => {
  const tenSecondHarness = createPopupHarness({ store: { seekSeconds: 10 } });
  await flushPromises();
  assert.equal(tenSecondHarness.elements["seek-interval"].value, "10");
  assert.equal(tenSecondHarness.elements["rewind-detail"].textContent, backDetail(10));
  assert.equal(tenSecondHarness.elements["forward-detail"].textContent, forwardDetail(10));

  const oneSecondHarness = createPopupHarness({ store: { seekSeconds: 1 } });
  await flushPromises();
  assert.equal(oneSecondHarness.elements["seek-interval"].value, "1");
  assert.equal(oneSecondHarness.elements["rewind-detail"].textContent, backDetail(1));
  assert.equal(oneSecondHarness.elements["forward-detail"].textContent, forwardDetail(1));

  const threeSecondHarness = createPopupHarness({ store: { seekSeconds: 3 } });
  await flushPromises();
  assert.equal(threeSecondHarness.elements["seek-interval"].value, "3");
  assert.equal(threeSecondHarness.elements["rewind-detail"].textContent, backDetail(3));
  assert.equal(threeSecondHarness.elements["forward-detail"].textContent, forwardDetail(3));
});

test("normalizes invalid stored values to 5 seconds", async () => {
  const harness = createPopupHarness({ store: { seekSeconds: 7 } });
  await flushPromises();

  assert.equal(harness.elements["seek-interval"].value, "5");
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(5));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(5));
});

test("saves a new interval and updates the shortcut details", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const select = harness.elements["seek-interval"];
  const status = harness.elements.status;

  select.value = "1";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.seekSeconds, 1);
  assert.equal(select.value, "1");
  assert.equal(select.disabled, false);
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(1));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(1));
  assert.equal(status.textContent, "Saved");
  assert.equal(status.classList.contains("is-visible"), true);
  assert.equal(status.classList.contains("is-error"), false);
  assert.equal(harness.timers.pendingCount(), 1);

  harness.timers.runAll();
  assert.equal(status.classList.contains("is-visible"), false);
  assert.equal(status.textContent, "");

  select.value = "10";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.seekSeconds, 10);
  assert.equal(select.value, "10");
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(10));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(10));
  assert.equal(status.textContent, "Saved");
  assert.equal(status.classList.contains("is-visible"), true);
});

test("normalizes an invalid selected value before saving", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const select = harness.elements["seek-interval"];
  select.value = "7";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.seekSeconds, 5);
  assert.equal(select.value, "5");
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(5));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(5));
  assert.equal(harness.elements.status.textContent, "Saved");
});

test("reverts the selection when saving fails", async () => {
  const harness = createPopupHarness({ store: { seekSeconds: 5 }, failSet: true });
  await flushPromises();

  const select = harness.elements["seek-interval"];
  const status = harness.elements.status;

  select.value = "10";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.seekSeconds, 5);
  assert.equal(select.value, "5");
  assert.equal(select.disabled, false);
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(5));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(5));
  assert.equal(status.textContent, "Couldn't save");
  assert.equal(status.classList.contains("is-visible"), true);
  assert.equal(status.classList.contains("is-error"), true);
  assert.equal(harness.timers.pendingCount(), 0);

  harness.timers.runAll();
  assert.equal(status.classList.contains("is-visible"), true);
});

test("falls back to 5 seconds when loading storage fails", async () => {
  const harness = createPopupHarness({ failGet: true });
  await flushPromises();

  const select = harness.elements["seek-interval"];
  assert.equal(select.value, "5");
  assert.equal(select.disabled, false);
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(5));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(5));
});

test("handles storage being unavailable", async () => {
  const document = createPopupDocument();
  const timers = createFakeTimers();
  createPopupContext({ document, chrome: { runtime: {} }, timers });
  await flushPromises();

  const select = document.elements["seek-interval"];
  assert.equal(select.value, "5");
  assert.equal(select.disabled, false);

  select.value = "10";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(select.value, "5");
  assert.equal(document.elements["rewind-detail"].textContent, backDetail(5));
  assert.equal(document.elements.status.textContent, "Couldn't save");
});

test("loads the default 1-frame step and updates its help text", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const frameSelect = harness.elements["frame-step"];
  assert.equal(frameSelect.value, "1");
  assert.equal(frameSelect.disabled, false);
  assert.equal(harness.elements["frame-help"].textContent, "Frame buttons and the frame selector on the video bar step by 1 frame.");
  assert.equal(harness.elements["frame-back-detail"].textContent, "Previous event · Back 1 frame fallback");
  assert.equal(harness.elements["frame-forward-detail"].textContent, "Next event · Forward 1 frame fallback");
  assert.equal(harness.elements["interval-help"].textContent, intervalHelp(5));
});

test("loads a stored frame step and normalizes invalid values", async () => {
  const tenFrameHarness = createPopupHarness({ store: { frameStepFrames: 10 } });
  await flushPromises();
  assert.equal(tenFrameHarness.elements["frame-step"].value, "10");
  assert.equal(
    tenFrameHarness.elements["frame-help"].textContent,
    "Frame buttons and the frame selector on the video bar step by 10 frames."
  );
  assert.equal(tenFrameHarness.elements["frame-back-detail"].textContent, "Previous event · Back 10 frames fallback");
  assert.equal(tenFrameHarness.elements["frame-forward-detail"].textContent, "Next event · Forward 10 frames fallback");
  assert.equal(tenFrameHarness.elements["rewind-detail"].textContent, backDetail(5, 10));
  assert.equal(tenFrameHarness.elements["forward-detail"].textContent, forwardDetail(5, 10));

  const invalidHarness = createPopupHarness({ store: { frameStepFrames: 7 } });
  await flushPromises();
  assert.equal(invalidHarness.elements["frame-step"].value, "1");
  assert.equal(
    invalidHarness.elements["frame-help"].textContent,
    "Frame buttons and the frame selector on the video bar step by 1 frame."
  );
});

test("saves a new frame step and updates its help text", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const frameSelect = harness.elements["frame-step"];
  const status = harness.elements.status;

  frameSelect.value = "15";
  await frameSelect.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.frameStepFrames, 15);
  assert.equal(frameSelect.value, "15");
  assert.equal(frameSelect.disabled, false);
  assert.equal(
    harness.elements["frame-help"].textContent,
    "Frame buttons and the frame selector on the video bar step by 15 frames."
  );
  assert.equal(harness.elements["frame-back-detail"].textContent, "Previous event · Back 15 frames fallback");
  assert.equal(harness.elements["frame-forward-detail"].textContent, "Next event · Forward 15 frames fallback");
  assert.equal(harness.elements["rewind-detail"].textContent, backDetail(5, 15));
  assert.equal(harness.elements["forward-detail"].textContent, forwardDetail(5, 15));
  assert.equal(status.textContent, "Saved");
  assert.equal(status.classList.contains("is-visible"), true);
  assert.equal(status.classList.contains("is-error"), false);
});

test("reverts the frame step when saving fails", async () => {
  const harness = createPopupHarness({ store: { frameStepFrames: 5 }, failSet: true });
  await flushPromises();

  const frameSelect = harness.elements["frame-step"];
  const status = harness.elements.status;

  frameSelect.value = "30";
  await frameSelect.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.frameStepFrames, 5);
  assert.equal(frameSelect.value, "5");
  assert.equal(frameSelect.disabled, false);
  assert.equal(
    harness.elements["frame-help"].textContent,
    "Frame buttons and the frame selector on the video bar step by 5 frames."
  );
  assert.equal(status.textContent, "Couldn't save");
  assert.equal(status.classList.contains("is-visible"), true);
  assert.equal(status.classList.contains("is-error"), true);
});

test("loads the default 1x playback speed and updates its help text", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const select = harness.elements["playback-rate"];
  assert.equal(select.value, "1");
  assert.equal(select.disabled, false);
  assert.equal(
    harness.elements["speed-help"].textContent,
    "Playback speed is 1x. The same speed selector is available on the video bar."
  );
});

test("loads a stored playback speed and normalizes invalid values", async () => {
  const storedHarness = createPopupHarness({ store: { playbackRate: 1.15 } });
  await flushPromises();
  assert.equal(storedHarness.elements["playback-rate"].value, "1.15");
  assert.equal(
    storedHarness.elements["speed-help"].textContent,
    "Playback speed is 1.15x. The same speed selector is available on the video bar."
  );

  const invalidHarness = createPopupHarness({ store: { playbackRate: 2 } });
  await flushPromises();
  assert.equal(invalidHarness.elements["playback-rate"].value, "1");
});

test("saves a new playback speed and updates its help text", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const select = harness.elements["playback-rate"];
  const status = harness.elements.status;

  select.value = "1.25";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.playbackRate, 1.25);
  assert.equal(select.value, "1.25");
  assert.equal(select.disabled, false);
  assert.equal(
    harness.elements["speed-help"].textContent,
    "Playback speed is 1.25x. The same speed selector is available on the video bar."
  );
  assert.equal(status.textContent, "Saved");
  assert.equal(status.classList.contains("is-visible"), true);
});

test("reverts the playback speed when saving fails", async () => {
  const harness = createPopupHarness({ store: { playbackRate: 1.1 }, failSet: true });
  await flushPromises();

  const select = harness.elements["playback-rate"];
  const status = harness.elements.status;

  select.value = "1.2";
  await select.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.playbackRate, 1.1);
  assert.equal(select.value, "1.1");
  assert.equal(select.disabled, false);
  assert.equal(
    harness.elements["speed-help"].textContent,
    "Playback speed is 1.1x. The same speed selector is available on the video bar."
  );
  assert.equal(status.textContent, "Couldn't save");
  assert.equal(status.classList.contains("is-error"), true);
});

test("loads the default enabled state and updates the toggle", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const toggle = harness.elements["enabled-toggle"];
  const state = harness.elements["enabled-state"];
  assert.equal(toggle.checked, true);
  assert.equal(toggle.disabled, false);
  assert.equal(state.textContent, "On");
  assert.equal(state.classList.contains("is-off"), false);
});

test("loads a stored disabled state and normalizes invalid values", async () => {
  const disabledHarness = createPopupHarness({ store: { enabled: false } });
  await flushPromises();
  assert.equal(disabledHarness.elements["enabled-toggle"].checked, false);
  assert.equal(disabledHarness.elements["enabled-state"].textContent, "Off");
  assert.equal(disabledHarness.elements["enabled-state"].classList.contains("is-off"), true);

  const invalidHarness = createPopupHarness({ store: { enabled: "off" } });
  await flushPromises();
  assert.equal(invalidHarness.elements["enabled-toggle"].checked, true);
  assert.equal(invalidHarness.elements["enabled-state"].textContent, "On");
});

test("saves the enabled toggle and updates its state", async () => {
  const harness = createPopupHarness();
  await flushPromises();

  const toggle = harness.elements["enabled-toggle"];
  const state = harness.elements["enabled-state"];
  const status = harness.elements.status;

  toggle.checked = false;
  await toggle.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.enabled, false);
  assert.equal(toggle.checked, false);
  assert.equal(toggle.disabled, false);
  assert.equal(state.textContent, "Off");
  assert.equal(state.classList.contains("is-off"), true);
  assert.equal(status.textContent, "Saved");
  assert.equal(status.classList.contains("is-visible"), true);

  toggle.checked = true;
  await toggle.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.enabled, true);
  assert.equal(toggle.checked, true);
  assert.equal(state.textContent, "On");
  assert.equal(state.classList.contains("is-off"), false);
  assert.equal(status.textContent, "Saved");
});

test("reverts the enabled toggle when saving fails", async () => {
  const harness = createPopupHarness({ store: { enabled: true }, failSet: true });
  await flushPromises();

  const toggle = harness.elements["enabled-toggle"];
  const state = harness.elements["enabled-state"];
  const status = harness.elements.status;

  toggle.checked = false;
  await toggle.dispatchEvent("change");
  await flushPromises();

  assert.equal(harness.fakeChrome.store.enabled, true);
  assert.equal(toggle.checked, true);
  assert.equal(toggle.disabled, false);
  assert.equal(state.textContent, "On");
  assert.equal(state.classList.contains("is-off"), false);
  assert.equal(status.textContent, "Couldn't save");
  assert.equal(status.classList.contains("is-visible"), true);
  assert.equal(status.classList.contains("is-error"), true);
});

test("exits quietly when the popup markup is missing", () => {
  const timers = createFakeTimers();
  assert.doesNotThrow(() => {
    createPopupContext({
      document: { getElementById: () => null },
      chrome: createFakeChrome().chrome,
      timers,
    });
  });
});
