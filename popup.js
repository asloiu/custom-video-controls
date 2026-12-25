(function () {
  "use strict";

  const settings = window.CustomVideoControls;
  if (!settings) return;

  const {
    STORAGE_KEY,
    DEFAULT_SEEK_SECONDS,
    normalizeSeekSeconds,
    FRAME_STEP_KEY,
    DEFAULT_FRAME_STEP,
    normalizeFrameStep,
    ENABLED_KEY,
    DEFAULT_ENABLED,
    normalizeEnabled,
  } = settings;

  const seekSelect = document.getElementById("seek-interval");
  const frameSelect = document.getElementById("frame-step");
  const enabledToggle = document.getElementById("enabled-toggle");
  const enabledState = document.getElementById("enabled-state");
  const status = document.getElementById("status");
  const rewindDetail = document.getElementById("rewind-detail");
  const forwardDetail = document.getElementById("forward-detail");
  const intervalHelp = document.getElementById("interval-help");
  const frameHelp = document.getElementById("frame-help");
  const frameBackDetail = document.getElementById("frame-back-detail");
  const frameForwardDetail = document.getElementById("frame-forward-detail");

  if (!seekSelect) return;

  let currentSeek = DEFAULT_SEEK_SECONDS;
  let currentFrameStep = DEFAULT_FRAME_STEP;
  let currentEnabled = DEFAULT_ENABLED;
  let statusTimer = null;

  function formatSeconds(seconds) {
    return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  }

  function formatFrames(frames) {
    return `${frames} ${frames === 1 ? "frame" : "frames"}`;
  }

  function updateSeekDetails(seconds) {
    const seek = formatSeconds(seconds);
    const frames = formatFrames(currentFrameStep);
    if (rewindDetail) rewindDetail.textContent = `Back ${seek} playing · ${frames} paused`;
    if (forwardDetail) forwardDetail.textContent = `Forward ${seek} playing · ${frames} paused`;
    if (intervalHelp) intervalHelp.textContent = `J and L seek by ${seek} while playing, or step frames while paused. The same interval is available on the video bar.`;
  }

  function updateFrameDetails(frames) {
    const seek = formatSeconds(currentSeek);
    const frameText = formatFrames(frames);
    if (frameHelp) frameHelp.textContent = `Frame buttons and the frame selector on the video bar step by ${frameText}.`;
    if (frameBackDetail) frameBackDetail.textContent = `Previous event · Back ${frameText} fallback`;
    if (frameForwardDetail) frameForwardDetail.textContent = `Next event · Forward ${frameText} fallback`;
    if (rewindDetail) rewindDetail.textContent = `Back ${seek} playing · ${frameText} paused`;
    if (forwardDetail) forwardDetail.textContent = `Forward ${seek} playing · ${frameText} paused`;
  }

  function updateEnabledDetails(isEnabled) {
    if (enabledToggle) enabledToggle.checked = isEnabled;
    if (enabledState) {
      enabledState.textContent = isEnabled ? "On" : "Off";
      enabledState.classList.toggle("is-off", !isEnabled);
    }
  }

  function showStatus(message, isError) {
    if (!status) return;

    if (statusTimer !== null) {
      clearTimeout(statusTimer);
      statusTimer = null;
    }

    status.textContent = message;
    status.classList.toggle("is-error", Boolean(isError));
    status.classList.add("is-visible");

    if (!isError) {
      statusTimer = setTimeout(() => {
        status.classList.remove("is-visible");
        status.textContent = "";
        statusTimer = null;
      }, 1600);
    }
  }

  function getStoredSettings() {
    return new Promise((resolve) => {
      const defaults = {
        seekSeconds: DEFAULT_SEEK_SECONDS,
        frameStepFrames: DEFAULT_FRAME_STEP,
        enabled: DEFAULT_ENABLED,
      };

      if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
        resolve(defaults);
        return;
      }

      try {
        chrome.storage.local.get(
          {
            [STORAGE_KEY]: DEFAULT_SEEK_SECONDS,
            [FRAME_STEP_KEY]: DEFAULT_FRAME_STEP,
            [ENABLED_KEY]: DEFAULT_ENABLED,
          },
          (result) => {
            if (chrome.runtime && chrome.runtime.lastError) {
              resolve(defaults);
              return;
            }
            resolve({
              seekSeconds: normalizeSeekSeconds(result ? result[STORAGE_KEY] : DEFAULT_SEEK_SECONDS),
              frameStepFrames: normalizeFrameStep(result ? result[FRAME_STEP_KEY] : DEFAULT_FRAME_STEP),
              enabled: normalizeEnabled(result ? result[ENABLED_KEY] : DEFAULT_ENABLED),
            });
          }
        );
      } catch {
        resolve(defaults);
      }
    });
  }

  function saveSetting(key, value) {
    return new Promise((resolve, reject) => {
      if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
        reject(new Error("Storage is unavailable."));
        return;
      }

      try {
        chrome.storage.local.set({ [key]: value }, () => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message || "Could not save settings."));
            return;
          }
          resolve();
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async function init() {
    seekSelect.disabled = true;
    if (frameSelect) frameSelect.disabled = true;
    if (enabledToggle) enabledToggle.disabled = true;

    try {
      const stored = await getStoredSettings();
      currentSeek = stored.seekSeconds;
      currentFrameStep = stored.frameStepFrames;
      currentEnabled = stored.enabled;

      seekSelect.value = String(currentSeek);
      updateSeekDetails(currentSeek);

      if (frameSelect) {
        frameSelect.value = String(currentFrameStep);
        updateFrameDetails(currentFrameStep);
      }

      updateEnabledDetails(currentEnabled);
    } finally {
      seekSelect.disabled = false;
      if (frameSelect) frameSelect.disabled = false;
      if (enabledToggle) enabledToggle.disabled = false;
    }
  }

  if (enabledToggle) {
    enabledToggle.addEventListener("change", async () => {
      const nextValue = normalizeEnabled(enabledToggle.checked);
      const previousValue = currentEnabled;

      enabledToggle.checked = nextValue;
      updateEnabledDetails(nextValue);
      enabledToggle.disabled = true;

      try {
        await saveSetting(ENABLED_KEY, nextValue);
        currentEnabled = nextValue;
        showStatus("Saved", false);
      } catch {
        enabledToggle.checked = previousValue;
        updateEnabledDetails(previousValue);
        showStatus("Couldn't save", true);
      } finally {
        enabledToggle.disabled = false;
      }
    });
  }

  seekSelect.addEventListener("change", async () => {
    const nextValue = normalizeSeekSeconds(seekSelect.value);
    const previousValue = currentSeek;

    seekSelect.value = String(nextValue);
    updateSeekDetails(nextValue);
    seekSelect.disabled = true;

    try {
      await saveSetting(STORAGE_KEY, nextValue);
      currentSeek = nextValue;
      showStatus("Saved", false);
    } catch {
      seekSelect.value = String(previousValue);
      updateSeekDetails(previousValue);
      showStatus("Couldn't save", true);
    } finally {
      seekSelect.disabled = false;
    }
  });

  if (frameSelect) {
    frameSelect.addEventListener("change", async () => {
      const nextValue = normalizeFrameStep(frameSelect.value);
      const previousValue = currentFrameStep;

      frameSelect.value = String(nextValue);
      updateFrameDetails(nextValue);
      frameSelect.disabled = true;

      try {
        await saveSetting(FRAME_STEP_KEY, nextValue);
        currentFrameStep = nextValue;
        showStatus("Saved", false);
      } catch {
        frameSelect.value = String(previousValue);
        updateFrameDetails(previousValue);
        showStatus("Couldn't save", true);
      } finally {
        frameSelect.disabled = false;
      }
    });
  }

  init();
})();
