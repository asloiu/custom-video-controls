(function () {
  "use strict";

  if (typeof HTMLMediaElement === "undefined") return;

  const prototype = HTMLMediaElement.prototype;
  const PATCHED = Symbol.for("custom-video-controls.play-patched");
  if (prototype[PATCHED]) return;

  const originalPlay = prototype.play;
  if (typeof originalPlay !== "function") return;

  prototype.play = function (...args) {
    const result = originalPlay.apply(this, args);
    if (result && typeof result.catch === "function") {
      try {
        result.catch(() => {});
      } catch {
        // Ignore non-standard play() return values.
      }
    }
    return result;
  };

  try {
    Object.defineProperty(prototype, PATCHED, {
      value: true,
      configurable: true,
    });
  } catch {
    prototype[PATCHED] = true;
  }
})();
