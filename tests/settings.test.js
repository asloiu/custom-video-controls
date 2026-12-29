"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const settings = require("../settings.js");

test("exports the expected defaults and options", () => {
  assert.equal(settings.STORAGE_KEY, "seekSeconds");
  assert.equal(settings.DEFAULT_SEEK_SECONDS, 5);
  assert.deepEqual(Array.from(settings.SEEK_OPTIONS), [1, 3, 5, 10]);
  assert.equal(settings.FRAME_STEP_KEY, "frameStepFrames");
  assert.equal(settings.DEFAULT_FRAME_STEP, 1);
  assert.deepEqual(Array.from(settings.FRAME_STEP_OPTIONS), [1, 5, 10, 15, 30]);
  assert.equal(settings.PLAYBACK_RATE_KEY, "playbackRate");
  assert.equal(settings.DEFAULT_PLAYBACK_RATE, 1);
  assert.deepEqual(Array.from(settings.PLAYBACK_RATE_OPTIONS), [1, 1.1, 1.15, 1.2, 1.25]);
  assert.equal(settings.ENABLED_KEY, "enabled");
  assert.equal(settings.DEFAULT_ENABLED, true);
  assert.ok(Object.isFrozen(settings));
  assert.ok(Object.isFrozen(settings.SEEK_OPTIONS));
  assert.ok(Object.isFrozen(settings.FRAME_STEP_OPTIONS));
  assert.ok(Object.isFrozen(settings.PLAYBACK_RATE_OPTIONS));
});

test("accepts only the supported seek intervals", () => {
  assert.equal(settings.normalizeSeekSeconds(1), 1);
  assert.equal(settings.normalizeSeekSeconds(3), 3);
  assert.equal(settings.normalizeSeekSeconds(5), 5);
  assert.equal(settings.normalizeSeekSeconds(10), 10);
  assert.equal(settings.normalizeSeekSeconds("1"), 1);
  assert.equal(settings.normalizeSeekSeconds("3"), 3);
  assert.equal(settings.normalizeSeekSeconds("5"), 5);
  assert.equal(settings.normalizeSeekSeconds("10"), 10);
  assert.equal(settings.normalizeSeekSeconds(" 10 "), 10);
});

test("falls back to 5 seconds for missing or invalid values", () => {
  for (const value of [undefined, null, "", "  ", 0, 2, 7, 15, -5, NaN, Infinity, "abc", "5abc", true, false, [], {}, [5]]) {
    assert.equal(settings.normalizeSeekSeconds(value), 5, `expected ${String(value)} to normalize to 5`);
  }
});

test("accepts only the supported frame step values", () => {
  for (const value of [1, 5, 10, 15, 30, "1", "5", "10", "15", "30", " 15 "]) {
    assert.equal(settings.normalizeFrameStep(value), Number(value), `expected ${String(value)} to normalize to ${Number(value)}`);
  }
});

test("falls back to 1 frame for missing or invalid frame step values", () => {
  for (const value of [undefined, null, "", "  ", 0, 2, 3, 7, 20, 60, -5, NaN, Infinity, "abc", "5abc", true, false, [], {}, [5]]) {
    assert.equal(settings.normalizeFrameStep(value), 1, `expected ${String(value)} to normalize to 1`);
  }
});

test("accepts only the supported playback rates", () => {
  for (const value of [1, 1.1, 1.15, 1.2, 1.25, "1", "1.1", "1.15", "1.2", "1.25", " 1.2 "]) {
    assert.equal(settings.normalizePlaybackRate(value), Number(value), `expected ${String(value)} to normalize to ${Number(value)}`);
  }
});

test("falls back to 1x for missing or invalid playback rates", () => {
  for (const value of [undefined, null, "", "  ", 0, 0.5, 1.5, 2, -1, NaN, Infinity, "abc", "1.2x", true, false, [], {}, [1.2]]) {
    assert.equal(settings.normalizePlaybackRate(value), 1, `expected ${String(value)} to normalize to 1`);
  }
});

test("normalizes the enabled toggle and defaults to enabled", () => {
  assert.equal(settings.normalizeEnabled(true), true);
  assert.equal(settings.normalizeEnabled(false), false);
  assert.equal(settings.normalizeEnabled("true"), true);
  assert.equal(settings.normalizeEnabled("false"), false);
  assert.equal(settings.normalizeEnabled(" TRUE "), true);
  assert.equal(settings.normalizeEnabled(" false "), false);

  for (const value of [undefined, null, "", "  ", 0, 1, "on", "off", "yes", "no", NaN, Infinity, [], {}, [false]]) {
    assert.equal(settings.normalizeEnabled(value), true, `expected ${String(value)} to normalize to true`);
  }
});
