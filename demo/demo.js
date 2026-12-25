(function () {
  "use strict";

  const video = document.getElementById("main-video");
  const state = document.getElementById("video-state");
  const time = document.getElementById("video-time");

  function formatTime(seconds) {
    return Number.isFinite(seconds) ? seconds.toFixed(1) : "0.0";
  }

  function updateState() {
    if (!video || !state) return;
    const playing = !video.paused && !video.ended;
    state.textContent = video.ended ? "Ended" : playing ? "Playing" : "Paused";
    state.classList.toggle("is-playing", playing);
  }

  function updateTime() {
    if (!video || !time) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    time.textContent = `${formatTime(video.currentTime)}s / ${formatTime(duration)}s`;
  }

  if (video) {
    for (const eventName of ["loadedmetadata", "durationchange", "timeupdate", "play", "pause", "ended", "seeking", "seeked"]) {
      video.addEventListener(eventName, () => {
        updateState();
        updateTime();
      });
    }

    video.addEventListener("error", () => {
      if (state) {
        state.textContent = "Video failed to load";
        state.classList.remove("is-playing");
      }
    });

    updateState();
    updateTime();
  }

  function requestFullscreenSafe(element) {
    if (!element || typeof element.requestFullscreen !== "function") return;
    try {
      const result = element.requestFullscreen();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      // Fullscreen may be blocked by the browser.
    }
  }

  const fullscreenContainer = document.getElementById("fullscreen-container");
  if (fullscreenContainer) {
    fullscreenContainer.addEventListener("click", () => {
      const card = video && typeof video.closest === "function" ? video.closest(".video-card") : null;
      requestFullscreenSafe(card);
    });
  }

  const fullscreenVideo = document.getElementById("fullscreen-video");
  if (fullscreenVideo) {
    fullscreenVideo.addEventListener("click", () => {
      requestFullscreenSafe(video);
    });
  }

  const counter = document.getElementById("page-shortcut-count");
  if (counter) {
    let count = 0;

    window.addEventListener(
      "keydown",
      (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;

        const code = event.code;
        const key = typeof event.key === "string" ? event.key.toLowerCase() : "";
        const isShortcut =
          code === "KeyJ" || code === "KeyK" || code === "KeyL" || key === "j" || key === "k" || key === "l";
        if (!isShortcut) return;

        const target = event.target;
        if (target && target.nodeType === 1) {
          if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return;
          if (target.isContentEditable) return;
          if (typeof target.closest === "function" && target.closest('[role="textbox"]')) return;
        }

        count += 1;
        counter.textContent = String(count);
      },
      true
    );
  }
})();
