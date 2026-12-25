(function (root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module && module.exports) {
    module.exports = api;
  } else {
    root.CustomVideoControls = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEY = "seekSeconds";
  const DEFAULT_SEEK_SECONDS = 5;
  const SEEK_OPTIONS = Object.freeze([1, 3, 5, 10]);

  const FRAME_STEP_KEY = "frameStepFrames";
  const DEFAULT_FRAME_STEP = 1;
  const FRAME_STEP_OPTIONS = Object.freeze([1, 5, 10, 15, 30]);

  const ENABLED_KEY = "enabled";
  const DEFAULT_ENABLED = true;

  function normalizeOption(value, options, fallback) {
    if (typeof value === "number") {
      return options.includes(value) ? value : fallback;
    }

    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      return options.includes(parsed) ? parsed : fallback;
    }

    return fallback;
  }

  function normalizeSeekSeconds(value) {
    return normalizeOption(value, SEEK_OPTIONS, DEFAULT_SEEK_SECONDS);
  }

  function normalizeFrameStep(value) {
    return normalizeOption(value, FRAME_STEP_OPTIONS, DEFAULT_FRAME_STEP);
  }

  function normalizeEnabled(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "true") return true;
      if (normalized === "false") return false;
    }
    return DEFAULT_ENABLED;
  }

  return Object.freeze({
    STORAGE_KEY,
    DEFAULT_SEEK_SECONDS,
    SEEK_OPTIONS,
    normalizeSeekSeconds,
    FRAME_STEP_KEY,
    DEFAULT_FRAME_STEP,
    FRAME_STEP_OPTIONS,
    normalizeFrameStep,
    ENABLED_KEY,
    DEFAULT_ENABLED,
    normalizeEnabled,
  });
});
