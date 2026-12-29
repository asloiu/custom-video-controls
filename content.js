(function () {
  "use strict";

  const settings = globalThis.CustomVideoControls;
  if (!settings) return;

  const {
    STORAGE_KEY,
    DEFAULT_SEEK_SECONDS,
    normalizeSeekSeconds,
    FRAME_STEP_KEY,
    DEFAULT_FRAME_STEP,
    normalizeFrameStep,
    PLAYBACK_RATE_KEY,
    DEFAULT_PLAYBACK_RATE,
    normalizePlaybackRate,
    ENABLED_KEY,
    DEFAULT_ENABLED,
    normalizeEnabled,
  } = settings;

  const ACTION_BY_CODE = Object.freeze({
    KeyJ: "rewind",
    KeyK: "toggle",
    KeyL: "forward",
    KeyP: "pan",
    KeyI: "edit",
    KeyD: "delete",
    ArrowLeft: "stepBack",
    ArrowRight: "stepForward",
  });

  const ACTION_BY_KEY = Object.freeze({
    j: "rewind",
    k: "toggle",
    l: "forward",
    p: "pan",
    i: "edit",
    d: "delete",
    arrowleft: "stepBack",
    arrowright: "stepForward",
  });

  const MEDIA_EVENTS = ["play", "playing", "pause", "ended", "timeupdate", "seeking", "seeked", "click", "loadeddata"];
  const DEFAULT_FRAME_RATE = 30;
  const MIN_FRAME_RATE = 20;
  const MAX_FRAME_RATE = 120;
  const EVENT_PANEL_PATTERN =
    /\b(events?|chapters?|timeline|markers?|transcript|playlist|segments?|highlights?|bookmarks?|cues?)\b|(?:events?|chapters?|markers?|timestamps?|highlights?|segments?|bookmarks?|transcript|timeline|playlist)(?:Panel|List|Container|Section|Item|Button|Play|Card|Row|Wrapper)/i;
  const EVENT_MARKER_PATTERN =
    /\b(events?|chapters?|markers?|timestamps?|highlights?|segments?|cues?|bookmarks?|transcript|timeline|playlist)\b|(?:events?|chapters?|markers?|timestamps?|highlights?|segments?|bookmarks?|transcript|timeline|playlist)(?:Panel|List|Container|Section|Item|Button|Play|Card|Row|Wrapper)/i;
  const EVENT_CONTROL_PATTERN = /\bevents?[-_\s]?(?:play|button|btn|item|card|row|entry)\b|(?:play|event)(?:Event|Button|Item|Card|Row)/i;
  const EVENT_ROW_PATTERN = /\b(?:event|chapter|marker|segment|highlight|bookmark|cue)[-_\s]?(?:row|item|card|entry|line|record)\b/i;
  const EVENT_PANEL_CONTAINER_PATTERN = /\b(?:panel|list|container|section|wrapper|sidebar|drawer|timeline|playlist)\b/i;
  const PLAY_MARKER_PATTERN = /\bplay\b|play(?:Event|Button|Item|Chapter|Marker|Card|Row)|jump\s+to\s+frame|[▶▷►⏵]/i;
  const EDIT_BUTTON_PATTERN = /\b(edit|pencil|modify|update)\b/i;
  const DELETE_BUTTON_PATTERN = /\b(delete|remove|trash|bin|destroy)\b/i;
  const EXCLUDED_EVENT_BUTTON_PATTERN =
    /\b(close|dismiss|delete|remove|edit|settings|menu|filter|search|expand|collapse|minimize|maximize|fullscreen|volume|mute|unmute|captions?|subtitles?|quality|speed|download|share|like|dislike|comment|comments|reply|copy|more|options|add|create|save|cancel|apply|reset|clear|sort|upload|import|export|refresh|reload|zoom|adjust)\b|\bplay[-_\s]?all\b|follow[-_\s]?video|pop[-_\s]?out|event[-_\s]?tray/i;
  const NAVIGATION_BUTTON_PATTERN = /\b(next|previous|prev|pagination|page|back|forward|scroll|first|last)\b/i;
  const UTILITY_TEXT_PATTERN =
    /^(close|dismiss|delete|remove|edit|settings|menu|filter|search|expand|collapse|minimize|maximize|fullscreen|volume|mute|unmute|captions?|subtitles?|quality|speed|download|share|like|dislike|comment|comments|reply|copy|more|options|play|pause)\s+(all|panel|events?|chapters?)$|^(close|dismiss|delete|remove|edit|settings|menu|filter|search|expand|collapse|minimize|maximize|fullscreen|volume|mute|unmute|captions?|subtitles?|quality|speed|download|share|like|dislike|comment|comments|reply|copy|more|options|next|previous|prev|back|forward|save|cancel|add|create|apply|reset|clear|sort|upload|import|export|refresh|reload|zoom)$|^(follow\s+video|pop\s+out(?:\s+event\s+tray)?|tag\s+off-camera\s+event|hide\s+boxes|periods|no\s+box\s+annotations.*)$/i;
  const EVENT_TIME_ATTRIBUTES = Object.freeze([
    "data-time",
    "data-timestamp",
    "data-start",
    "data-start-time",
    "data-start-seconds",
    "data-seek",
    "data-seconds",
    "data-timecode",
    "data-offset",
    "data-event-time",
    "data-event-timestamp",
    "data-time-start",
    "data-video-time",
    "data-seek-time",
  ]);
  const LOAD_MORE_EVENTS_PATTERN = /\b(?:load|show|view)\s+more(?:\s+events?)?\b|\bmore\s+events?\b/i;
  const LOAD_MORE_POLL_INTERVAL_MS = 100;
  const LOAD_MORE_MAX_ATTEMPTS = 80;
  const LOAD_MORE_MAX_BATCHES = 100;
  const EXTENSION_VERSION = "1.0.43";
  const EVENT_ROW_HIGHLIGHT_CLASS = "cvc-row-focus";
  const EVENT_TIME_TOLERANCE = 0.5;
  const EVENT_TIME_EPSILON = 0.0001;
  const EVENT_CURRENT_ROW_TOLERANCE = 1;
  const EVENT_ANCHOR_RECENT_MS = 1500;
  const ACTION_STACK_TRANSITION_SECONDS = 0.35;
  const ACTION_STACK_STEP_PX = 32;

  let seekSeconds = DEFAULT_SEEK_SECONDS;
  let frameStepFrames = DEFAULT_FRAME_STEP;
  let playbackRate = DEFAULT_PLAYBACK_RATE;
  let enabled = DEFAULT_ENABLED;
  let hasLiveSetting = false;
  let lastActiveVideo = null;
  let explicitActiveVideo = null;
  let panModeVideo = null;
  let panDrag = null;
  let panSuppressClick = false;
  let panHoverElement = null;
  let lastPointer = null;
  let lastEventNavigationDebug = null;
  let lastEventEditDebug = null;
  let lastEventDeleteDebug = null;
  let lastFieldPositionAutoSaveDebug = null;
  let lastEventAnchor = null;
  const learnedEventTimestamps = new Map();
  let pendingEventLoad = null;
  let lastEventLoadMoreDebug = null;
  let eventHighlightTimer = null;
  let actionStack = null;
  let actionStackItems = null;
  let actionStackRafId = null;
  let actionStackCandidates = null;
  const highlightedEventRows = new Set();
  const handledKeys = new Set();
  const settingsListeners = new Set();
  const frameRates = new WeakMap();
  const frameSamples = new WeakMap();
  const frameObservers = new WeakSet();
  const shadowRootCache = new WeakMap();
  const overlayVideos = new WeakSet();
  const playbackStates = new WeakMap();
  const playbackHints = new WeakMap();
  const playbackActivity = new WeakMap();
  const lastSeekAt = new WeakMap();
  const panOffsets = new WeakMap();
  const panBaseTranslates = new WeakMap();
  const panOriginalStyles = new WeakMap();
  const panHoverOriginals = new Map();
  const movedVideos = new Set();

  function getShadowRoot(element) {
    if (!element || element.nodeType !== 1) return null;
    const cached = shadowRootCache.get(element);
    if (cached) return cached;

    let root = element.shadowRoot || null;
    if (
      !root &&
      typeof chrome !== "undefined" &&
      chrome.dom &&
      typeof chrome.dom.openOrClosedShadowRoot === "function"
    ) {
      try {
        root = chrome.dom.openOrClosedShadowRoot(element) || null;
      } catch {
        root = null;
      }
    }

    if (root) shadowRootCache.set(element, root);
    return root;
  }

  function notifySettingsChanged() {
    const snapshot = { seekSeconds, frameStepFrames, enabled };
    for (const listener of Array.from(settingsListeners)) {
      try {
        listener(snapshot);
      } catch {
        // A listener should not break keyboard handling or other listeners.
      }
    }
  }

  function onSettingsChanged(listener) {
    if (typeof listener !== "function") return () => {};
    settingsListeners.add(listener);
    return () => settingsListeners.delete(listener);
  }

  function loadSettings() {
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      return;
    }

    try {
      chrome.storage.local.get(
        {
          [STORAGE_KEY]: DEFAULT_SEEK_SECONDS,
          [FRAME_STEP_KEY]: DEFAULT_FRAME_STEP,
          [PLAYBACK_RATE_KEY]: DEFAULT_PLAYBACK_RATE,
          [ENABLED_KEY]: DEFAULT_ENABLED,
        },
        (result) => {
          if (chrome.runtime && chrome.runtime.lastError) return;
          if (hasLiveSetting) return;

          const nextSeek = normalizeSeekSeconds(result ? result[STORAGE_KEY] : DEFAULT_SEEK_SECONDS);
          const nextFrameStep = normalizeFrameStep(result ? result[FRAME_STEP_KEY] : DEFAULT_FRAME_STEP);
          const nextPlaybackRate = normalizePlaybackRate(
            result ? result[PLAYBACK_RATE_KEY] : DEFAULT_PLAYBACK_RATE
          );
          const nextEnabled = normalizeEnabled(result ? result[ENABLED_KEY] : DEFAULT_ENABLED);
          const changed =
            nextSeek !== seekSeconds ||
            nextFrameStep !== frameStepFrames ||
            nextPlaybackRate !== playbackRate ||
            nextEnabled !== enabled;
          seekSeconds = nextSeek;
          frameStepFrames = nextFrameStep;
          playbackRate = nextPlaybackRate;
          enabled = nextEnabled;
          if (!enabled) {
            handledKeys.clear();
            resetAllPanPositions();
          }
          if (nextPlaybackRate !== DEFAULT_PLAYBACK_RATE) applyPlaybackRateToActiveVideo();
          if (changed) notifySettingsChanged();
        }
      );
    } catch {
      seekSeconds = DEFAULT_SEEK_SECONDS;
      frameStepFrames = DEFAULT_FRAME_STEP;
      playbackRate = DEFAULT_PLAYBACK_RATE;
      enabled = DEFAULT_ENABLED;
    }
  }

  function handleStorageChange(changes, areaName) {
    if (areaName !== "local" || !changes) return;

    let changed = false;

    if (Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY)) {
      const change = changes[STORAGE_KEY];
      if (change) {
        hasLiveSetting = true;
        const next = normalizeSeekSeconds(change.newValue);
        if (next !== seekSeconds) {
          seekSeconds = next;
          changed = true;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(changes, FRAME_STEP_KEY)) {
      const change = changes[FRAME_STEP_KEY];
      if (change) {
        hasLiveSetting = true;
        const next = normalizeFrameStep(change.newValue);
        if (next !== frameStepFrames) {
          frameStepFrames = next;
          changed = true;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(changes, PLAYBACK_RATE_KEY)) {
      const change = changes[PLAYBACK_RATE_KEY];
      if (change) {
        hasLiveSetting = true;
        const next = normalizePlaybackRate(change.newValue);
        if (next !== playbackRate) {
          playbackRate = next;
          applyPlaybackRateToActiveVideo();
          changed = true;
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(changes, ENABLED_KEY)) {
      const change = changes[ENABLED_KEY];
      if (change) {
        hasLiveSetting = true;
        const next = normalizeEnabled(change.newValue);
        if (next !== enabled) {
          enabled = next;
          if (!enabled) {
            handledKeys.clear();
            resetAllPanPositions();
          }
          changed = true;
        }
      }
    }

    if (changed) notifySettingsChanged();
  }

  function applyPlaybackRate(video, rate = playbackRate) {
    if (!video) return;
    try {
      if (Number.isFinite(rate) && video.playbackRate !== rate) {
        video.playbackRate = rate;
      }
    } catch {
      // Ignore players that reject playbackRate changes.
    }
  }

  function applyPlaybackRateToActiveVideo() {
    let video = null;
    try {
      video = findActiveVideo();
    } catch {
      video = null;
    }
    applyPlaybackRate(video, playbackRate);
  }

  function setSeekSeconds(value) {
    const next = normalizeSeekSeconds(value);
    const changed = next !== seekSeconds;
    seekSeconds = next;
    hasLiveSetting = true;
    if (changed) notifySettingsChanged();

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      try {
        chrome.storage.local.set({ [STORAGE_KEY]: next }, () => {
          if (chrome.runtime && chrome.runtime.lastError) return;
        });
      } catch {
        // Keep the local value even if persistence is unavailable.
      }
    }

    return next;
  }

  function setFrameStepFrames(value) {
    const next = normalizeFrameStep(value);
    const changed = next !== frameStepFrames;
    frameStepFrames = next;
    hasLiveSetting = true;
    if (changed) notifySettingsChanged();

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      try {
        chrome.storage.local.set({ [FRAME_STEP_KEY]: next }, () => {
          if (chrome.runtime && chrome.runtime.lastError) return;
        });
      } catch {
        // Keep the local value even if persistence is unavailable.
      }
    }

    return next;
  }

  function setPlaybackRate(value, targetVideo = null) {
    const next = normalizePlaybackRate(value);
    const changed = next !== playbackRate;
    playbackRate = next;
    hasLiveSetting = true;
    if (targetVideo) {
      applyPlaybackRate(targetVideo, next);
    } else {
      applyPlaybackRateToActiveVideo();
    }
    if (changed) notifySettingsChanged();

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      try {
        chrome.storage.local.set({ [PLAYBACK_RATE_KEY]: next }, () => {
          if (chrome.runtime && chrome.runtime.lastError) return;
        });
      } catch {
        // Keep the local value even if persistence is unavailable.
      }
    }

    return next;
  }

  function setEnabled(value) {
    const next = normalizeEnabled(value);
    const changed = next !== enabled;
    enabled = next;
    hasLiveSetting = true;
    if (!enabled) {
      handledKeys.clear();
      resetAllPanPositions();
      clearPendingEventLoad();
      clearEventHighlightTimer();
      clearEventHighlight();
    } else {
      refreshEventHighlightForActiveVideo();
    }
    if (changed) notifySettingsChanged();

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      try {
        chrome.storage.local.set({ [ENABLED_KEY]: next }, () => {
          if (chrome.runtime && chrome.runtime.lastError) return;
        });
      } catch {
        // Keep the local value even if persistence is unavailable.
      }
    }

    return next;
  }

  function getAction(event) {
    if (typeof event.code === "string" && ACTION_BY_CODE[event.code]) {
      return ACTION_BY_CODE[event.code];
    }

    if (typeof event.key === "string") {
      return ACTION_BY_KEY[event.key.toLowerCase()] || null;
    }

    return null;
  }

  function getKeyId(event) {
    if (typeof event.code === "string" && event.code) return event.code;
    if (typeof event.key === "string" && event.key) return event.key.toLowerCase();
    return "";
  }

  const NON_TEXT_INPUT_TYPES = new Set([
    "button",
    "checkbox",
    "color",
    "file",
    "hidden",
    "image",
    "radio",
    "range",
    "reset",
    "submit",
  ]);

  function isNonTextInput(target) {
    if (!target || target.tagName !== "INPUT") return false;
    let type = "";
    try {
      type = target.type || (typeof target.getAttribute === "function" ? target.getAttribute("type") : "") || "text";
    } catch {
      type = "text";
    }
    return NON_TEXT_INPUT_TYPES.has(String(type).toLowerCase());
  }

  function isReadOnlyControl(target) {
    if (!target) return false;
    if (target.readOnly === true || target.disabled === true) return true;
    try {
      return typeof target.getAttribute === "function" && target.getAttribute("aria-readonly") === "true";
    } catch {
      return false;
    }
  }

  function isEditableTarget(event, allowInteractive = false) {
    try {
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      let target = path.length > 0 ? path[0] : event.target;

      if (target && target.nodeType === 3) target = target.parentElement;
      if (!target || target.nodeType !== 1) return false;

      const tagName = target.tagName;
      if (tagName === "TEXTAREA") return !(allowInteractive && isReadOnlyControl(target));
      if (tagName === "INPUT") {
        return !(allowInteractive && (isNonTextInput(target) || isReadOnlyControl(target)));
      }
      if (tagName === "SELECT") return !allowInteractive;
      if (target.isContentEditable === true) return true;
      if (typeof target.closest === "function" && target.closest('[role="textbox"]')) return true;

      const doc = target.ownerDocument;
      return Boolean(doc && doc.designMode === "on");
    } catch {
      return true;
    }
  }

  function collectVideos(root, result, visited, seen, includeFrames = true) {
    if (!root || visited.has(root)) return;
    visited.add(root);

    const rootShadow = getShadowRoot(root);
    if (rootShadow) {
      collectVideos(rootShadow, result, visited, seen, includeFrames);
    }

    if (typeof root.querySelectorAll !== "function") return;

    for (const video of root.querySelectorAll("video")) {
      if (!seen.has(video)) {
        seen.add(video);
        result.push(video);
      }
    }

    for (const element of root.querySelectorAll("*")) {
      const elementShadow = getShadowRoot(element);
      if (elementShadow) {
        collectVideos(elementShadow, result, visited, seen, includeFrames);
      }

      if (includeFrames && element.tagName === "IFRAME") {
        let frameDocument = null;
        try {
          frameDocument = element.contentDocument;
        } catch {
          frameDocument = null;
        }
        if (frameDocument) {
          collectVideos(frameDocument, result, visited, seen, includeFrames);
        }
      }
    }
  }

  function getDocumentVideos() {
    const videos = [];
    collectVideos(document, videos, new Set(), new Set(), false);
    return videos;
  }

  function getVisibleArea(video) {
    if (!video || !video.isConnected) return 0;

    const rect = video.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return 0;

    const view = video.ownerDocument && video.ownerDocument.defaultView;
    if (view) {
      const style = view.getComputedStyle(video);
      if (style && (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse")) {
        return 0;
      }
    }

    if (!view) return rect.width * rect.height;

    const viewWidth = view.innerWidth || 0;
    const viewHeight = view.innerHeight || 0;
    if (viewWidth <= 0 || viewHeight <= 0) return 0;

    const width = Math.max(0, Math.min(rect.right, viewWidth) - Math.max(rect.left, 0));
    const height = Math.max(0, Math.min(rect.bottom, viewHeight) - Math.max(rect.top, 0));
    return width * height;
  }

  function findCanvasFallbackArea(video) {
    let ancestor =
      video.parentElement || (video.parentNode && video.parentNode.nodeType === 11 ? video.parentNode : null);

    for (let depth = 0; ancestor && depth < 4; depth += 1) {
      if (ancestor === document.body || ancestor === document.documentElement) break;

      if (typeof ancestor.querySelectorAll === "function") {
        for (const canvas of ancestor.querySelectorAll("canvas")) {
          const rect = canvas.getBoundingClientRect();
          if (!rect || rect.width < 80 || rect.height < 60) continue;
          const area = getVisibleArea(canvas);
          if (area > 0) return area;
        }
      }

      if (ancestor.nodeType === 11) {
        ancestor = ancestor.host || null;
      } else {
        ancestor = ancestor.parentElement || null;
      }
    }

    return 0;
  }

  function isVideoPaused(video) {
    if (!video) return true;
    if (video.paused || video.ended || video.playbackRate === 0) return true;
    if (playbackStates.get(video) === false) return true;
    if (playbackHints.get(video) === true) return true;
    const activity = playbackActivity.get(video);
    if (activity && Date.now() - activity > 600) return true;
    return false;
  }

  function setPlaybackHint(video, paused) {
    if (!video) return;
    if (typeof paused === "boolean") playbackHints.set(video, paused);
    else playbackHints.delete(video);
  }

  function markActiveVideo(video) {
    if (!video) return;
    explicitActiveVideo = video;
    lastActiveVideo = video;
  }

  function dispatchDocumentEvent(type) {
    try {
      if (typeof Event === "function") {
        document.dispatchEvent(new Event(type));
      } else if (typeof document.createEvent === "function") {
        const event = document.createEvent("Event");
        event.initEvent(type, true, false);
        document.dispatchEvent(event);
      }
    } catch {
      // Overlay repositioning is best-effort.
    }
  }

  function readInlineStyle(element, property) {
    if (!element || !element.style) return { value: "", priority: "" };
    try {
      return {
        value: element.style.getPropertyValue(property) || "",
        priority:
          typeof element.style.getPropertyPriority === "function"
            ? element.style.getPropertyPriority(property) || ""
            : "",
      };
    } catch {
      return { value: "", priority: "" };
    }
  }

  function writeInlineStyle(element, property, value, priority = "important") {
    if (!element || !element.style) return;
    try {
      element.style.setProperty(property, value, priority);
    } catch {
      // Ignore elements that reject inline style changes.
    }
  }

  function restoreInlineStyle(element, property, saved) {
    if (!element || !element.style) return;
    try {
      if (saved && saved.value) {
        element.style.setProperty(property, saved.value, saved.priority || "");
      } else {
        element.style.removeProperty(property);
      }
    } catch {
      // Ignore elements that reject inline style changes.
    }
  }

  function getPanOffset(video) {
    return panOffsets.get(video) || { x: 0, y: 0 };
  }

  function isVideoMoved(video) {
    return Boolean(video && movedVideos.has(video));
  }

  function getPanScale(video) {
    try {
      const rect = video.getBoundingClientRect();
      const width = video.offsetWidth || video.clientWidth;
      const height = video.offsetHeight || video.clientHeight;
      if (rect && width > 0 && height > 0) {
        const scaleX = rect.width / width;
        const scaleY = rect.height / height;
        if (Number.isFinite(scaleX) && Number.isFinite(scaleY) && scaleX > 0 && scaleY > 0) {
          return { x: scaleX, y: scaleY };
        }
      }
    } catch {
      // Fall back to 1:1 pointer movement.
    }
    return { x: 1, y: 1 };
  }

  function getPanCursorParent(video) {
    const parent = video && video.parentElement;
    if (!parent || parent === document.body || parent === document.documentElement) return null;
    try {
      const videoRect = video.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      if (
        videoRect &&
        parentRect &&
        parentRect.width <= videoRect.width * 1.5 + 40 &&
        parentRect.height <= videoRect.height * 1.5 + 40
      ) {
        return parent;
      }
    } catch {
      // Fall back to styling only the video element.
    }
    return null;
  }

  function setPanCursor(video, cursor) {
    writeInlineStyle(video, "cursor", cursor, "important");
    const saved = panOriginalStyles.get(video);
    if (saved && saved.parent) {
      writeInlineStyle(saved.parent, "cursor", cursor, "important");
    }
    if (panHoverElement) {
      writeInlineStyle(panHoverElement, "cursor", cursor, "important");
    }
  }

  function restorePanHoverElement() {
    if (!panHoverElement) return;
    const saved = panHoverOriginals.get(panHoverElement);
    restoreInlineStyle(panHoverElement, "cursor", saved);
    panHoverOriginals.delete(panHoverElement);
    panHoverElement = null;
  }

  function setPanHoverElement(element, cursor) {
    if (panHoverElement && panHoverElement !== element) {
      restorePanHoverElement();
    }
    if (!element) return;
    if (!panHoverOriginals.has(element)) {
      panHoverOriginals.set(element, readInlineStyle(element, "cursor"));
    }
    panHoverElement = element;
    writeInlineStyle(element, "cursor", cursor, "important");
  }

  function isInteractiveElement(target) {
    if (!target || target.nodeType !== 1) return false;
    const tagName = target.tagName;
    if (
      tagName === "BUTTON" ||
      tagName === "A" ||
      tagName === "INPUT" ||
      tagName === "SELECT" ||
      tagName === "TEXTAREA"
    ) {
      return true;
    }
    if (target.isContentEditable === true) return true;
    if (
      typeof target.closest === "function" &&
      target.closest('[role="button"], [role="slider"], [role="menuitem"]')
    ) {
      return true;
    }
    return false;
  }

  function isPointInVideoRect(x, y, video) {
    if (!video || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const rect = video.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function isEligiblePanHoverTarget(target, x, y, insideOverlay) {
    if (!panModeVideo || !target || target.nodeType !== 1) return false;
    if (target === panModeVideo) return false;
    const saved = panOriginalStyles.get(panModeVideo);
    if (saved && saved.parent === target) return false;
    if (insideOverlay) return false;
    if (isInteractiveElement(target)) return false;
    return isPointInVideoRect(x, y, panModeVideo);
  }

  function updatePanHoverFromPoint() {
    if (!panModeVideo || !lastPointer) return;
    if (typeof document.elementFromPoint !== "function") return;
    let target = null;
    try {
      target = document.elementFromPoint(lastPointer.x, lastPointer.y);
    } catch {
      target = null;
    }
    if (!target) {
      restorePanHoverElement();
      return;
    }
    const insideOverlay = isInsideOverlayElement(target);
    if (isEligiblePanHoverTarget(target, lastPointer.x, lastPointer.y, insideOverlay)) {
      setPanHoverElement(target, "grab");
    } else {
      restorePanHoverElement();
    }
  }

  function applyPanOffset(video, x, y) {
    if (!video) return;
    const offset = {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
    };
    panOffsets.set(video, offset);

    if (offset.x === 0 && offset.y === 0) {
      const base = panBaseTranslates.get(video);
      if (base && base.value) {
        restoreInlineStyle(video, "translate", base);
      } else if (video.style) {
        try {
          video.style.removeProperty("translate");
        } catch {
          // Ignore elements that reject inline style changes.
        }
      }
      movedVideos.delete(video);
    } else {
      if (!panBaseTranslates.has(video)) {
        panBaseTranslates.set(video, readInlineStyle(video, "translate"));
      }
      writeInlineStyle(video, "translate", `${offset.x}px ${offset.y}px`, "important");
      movedVideos.add(video);
    }

    dispatchDocumentEvent("cvc-video-transform");
  }

  function resetPanPosition(video) {
    if (!video) return;
    applyPanOffset(video, 0, 0);
    panOffsets.delete(video);
    movedVideos.delete(video);
    if (panModeVideo !== video) {
      panBaseTranslates.delete(video);
    }
  }

  function resetAllPanPositions() {
    for (const video of Array.from(movedVideos)) {
      applyPanOffset(video, 0, 0);
      panOffsets.delete(video);
      panBaseTranslates.delete(video);
      movedVideos.delete(video);
    }
    if (panModeVideo) {
      disablePanMode(panModeVideo);
    }
    restorePanHoverElement();
    for (const [element, saved] of Array.from(panHoverOriginals.entries())) {
      restoreInlineStyle(element, "cursor", saved);
    }
    panHoverOriginals.clear();
    dispatchDocumentEvent("cvc-pan-mode-change");
  }

  function enablePanMode(video) {
    if (!video) return;
    if (panModeVideo && panModeVideo !== video) {
      disablePanMode(panModeVideo);
    }
    if (panModeVideo === video) return;

    if (!panBaseTranslates.has(video)) {
      panBaseTranslates.set(video, readInlineStyle(video, "translate"));
    }
    const parent = getPanCursorParent(video);
    panOriginalStyles.set(video, {
      cursor: readInlineStyle(video, "cursor"),
      transition: readInlineStyle(video, "transition"),
      parent,
      parentCursor: parent ? readInlineStyle(parent, "cursor") : null,
    });
    panModeVideo = video;
    panSuppressClick = false;
    writeInlineStyle(video, "transition", "none", "important");
    setPanCursor(video, "grab");
    updatePanHoverFromPoint();
    dispatchDocumentEvent("cvc-pan-mode-change");
  }

  function disablePanMode(video) {
    if (!video || panModeVideo !== video) return;
    if (panDrag && panDrag.video === video) {
      panDrag = null;
    }

    restorePanHoverElement();
    for (const [element, saved] of Array.from(panHoverOriginals.entries())) {
      restoreInlineStyle(element, "cursor", saved);
    }
    panHoverOriginals.clear();

    const saved = panOriginalStyles.get(video);
    if (saved) {
      restoreInlineStyle(video, "cursor", saved.cursor);
      restoreInlineStyle(video, "transition", saved.transition);
      if (saved.parent) {
        restoreInlineStyle(saved.parent, "cursor", saved.parentCursor);
      }
      panOriginalStyles.delete(video);
    } else if (video.style) {
      try {
        video.style.removeProperty("cursor");
        video.style.removeProperty("transition");
      } catch {
        // Ignore elements that reject inline style changes.
      }
    }

    if (movedVideos.has(video) || panOffsets.has(video)) {
      applyPanOffset(video, 0, 0);
    }
    panOffsets.delete(video);
    panBaseTranslates.delete(video);
    movedVideos.delete(video);
    panModeVideo = null;
    panSuppressClick = false;
    dispatchDocumentEvent("cvc-pan-mode-change");
  }

  function togglePanMode(video) {
    if (!video) return;
    if (panModeVideo === video) {
      disablePanMode(video);
    } else {
      enablePanMode(video);
    }
  }

  function isPanMode(video) {
    return Boolean(video && panModeVideo === video);
  }

  function getEventTarget(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    return path.length > 0 ? path[0] : event.target;
  }

  function isInsideOverlay(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    for (const node of path) {
      if (node && node.tagName === "CVC-OVERLAY") return true;
    }
    return false;
  }

  function isInsideOverlayElement(target) {
    let node = target;
    const seen = new Set();
    while (node && !seen.has(node)) {
      seen.add(node);
      if (node.tagName === "CVC-OVERLAY") return true;
      if (node.host) {
        node = node.host;
        continue;
      }
      node = node.parentNode || null;
    }
    return false;
  }

  function isPanTarget(event, video) {
    const target = getEventTarget(event);
    if (target === video) return true;
    if (isInsideOverlay(event)) return false;
    if (isInteractiveElement(target)) return false;
    return isPointInVideoRect(event.clientX, event.clientY, video);
  }

  function handlePointerDown(event) {
    if (!enabled || !panModeVideo) return;
    if (event.isPrimary === false) return;
    if (typeof event.button === "number" && event.button !== 0) return;
    if (!isPanTarget(event, panModeVideo)) return;

    if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      lastPointer = { x: event.clientX, y: event.clientY };
    }
    const target = getEventTarget(event);
    if (target === panModeVideo) {
      restorePanHoverElement();
    } else if (isEligiblePanHoverTarget(target, event.clientX, event.clientY, isInsideOverlay(event))) {
      setPanHoverElement(target, "grabbing");
    }
    const offset = getPanOffset(panModeVideo);
    panDrag = {
      video: panModeVideo,
      pointerId: event.pointerId,
      startX: Number.isFinite(event.clientX) ? event.clientX : 0,
      startY: Number.isFinite(event.clientY) ? event.clientY : 0,
      startOffsetX: offset.x,
      startOffsetY: offset.y,
      moved: false,
    };
    panSuppressClick = false;
    setPanCursor(panModeVideo, "grabbing");
    try {
      if (typeof panModeVideo.setPointerCapture === "function" && event.pointerId !== undefined) {
        panModeVideo.setPointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture is optional.
    }
    suppressEvent(event);
  }

  function handlePointerMove(event) {
    if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      lastPointer = { x: event.clientX, y: event.clientY };
    }

    if (panDrag) {
      if (
        event.pointerId !== undefined &&
        panDrag.pointerId !== undefined &&
        event.pointerId !== panDrag.pointerId
      ) {
        return;
      }

      const clientX = Number.isFinite(event.clientX) ? event.clientX : panDrag.startX;
      const clientY = Number.isFinite(event.clientY) ? event.clientY : panDrag.startY;
      const viewportDx = clientX - panDrag.startX;
      const viewportDy = clientY - panDrag.startY;
      if (!panDrag.moved && Math.hypot(viewportDx, viewportDy) >= 3) {
        panDrag.moved = true;
      }
      const scale = getPanScale(panDrag.video);
      const dx = viewportDx / scale.x;
      const dy = viewportDy / scale.y;
      applyPanOffset(panDrag.video, panDrag.startOffsetX + dx, panDrag.startOffsetY + dy);
      suppressEvent(event);
      return;
    }

    if (!enabled || !panModeVideo) return;
    const target = getEventTarget(event);
    const insideOverlay = isInsideOverlay(event);
    if (isEligiblePanHoverTarget(target, event.clientX, event.clientY, insideOverlay)) {
      setPanHoverElement(target, "grab");
    } else {
      restorePanHoverElement();
    }
  }

  function handlePointerUp(event) {
    if (!panDrag) return;
    if (
      event.pointerId !== undefined &&
      panDrag.pointerId !== undefined &&
      event.pointerId !== panDrag.pointerId
    ) {
      return;
    }

    const drag = panDrag;
    panDrag = null;
    try {
      if (typeof drag.video.releasePointerCapture === "function" && drag.pointerId !== undefined) {
        drag.video.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // Pointer capture is optional.
    }
    if (panModeVideo === drag.video) {
      setPanCursor(drag.video, "grab");
    }
    if (drag.moved) panSuppressClick = true;
    suppressEvent(event);
  }

  let fieldPositionAutoSaveToken = 0;

  function findFieldPositionSvg(target) {
    let node = target && target.nodeType === 1 ? target : null;
    for (let depth = 0; node && depth < 8; depth += 1) {
      if (String(node.tagName || "").toLowerCase() === "svg") {
        const viewBox = typeof node.getAttribute === "function" ? node.getAttribute("viewBox") : null;
        const className =
          typeof node.className === "string"
            ? node.className
            : node.className && typeof node.className.baseVal === "string"
              ? node.className.baseVal
              : "";
        let ancestor = node.parentElement;
        let hasFieldPositionText = false;
        for (let ancestorDepth = 0; ancestor && ancestorDepth < 5; ancestorDepth += 1) {
          const text = typeof ancestor.textContent === "string" ? ancestor.textContent : "";
          if (/field position/i.test(text)) {
            hasFieldPositionText = true;
            break;
          }
          ancestor = ancestor.parentElement;
        }
        const crosshair = /cursor-crosshair/i.test(className);
        const looksLikePitch =
          (viewBox === "0 0 400 300" && crosshair) || (crosshair && hasFieldPositionText);
        if (looksLikePitch) {
          return node;
        }
      }
      node = node.parentElement;
    }
    return null;
  }

  function findEventModalContainer(elements = null) {
    const list =
      elements ||
      (document && typeof document.querySelectorAll === "function"
        ? Array.from(document.querySelectorAll("*"))
        : []);
    for (const element of list) {
      if (String(element.tagName || "").toLowerCase() !== "svg") continue;
      const viewBox = typeof element.getAttribute === "function" ? element.getAttribute("viewBox") : null;
      const className =
        typeof element.className === "string"
          ? element.className
          : element.className && typeof element.className.baseVal === "string"
            ? element.className.baseVal
            : "";
      if (viewBox !== "0 0 400 300" || !/cursor-crosshair/i.test(className)) continue;
      let ancestor = element.parentElement;
      for (let depth = 0; ancestor && depth < 12; depth += 1) {
        if (ancestor === document.body || ancestor === document.documentElement) break;
        const ancestorClass = typeof ancestor.className === "string" ? ancestor.className : "";
        if (/w-\[min\(/.test(ancestorClass) || /bg-card/.test(ancestorClass)) return ancestor;
        ancestor = ancestor.parentElement;
      }
      return element.parentElement ? element.parentElement.parentElement : null;
    }
    return null;
  }

  function isInsideEventModal(element) {
    const modal = findEventModalContainer();
    return Boolean(modal && isDescendantOf(element, modal));
  }

  function isSaveEventButton(element) {
    if (!isButtonElement(element)) return false;
    return /\bsave\b[\s\S]{0,24}\bevents?\b/i.test(getControlText(element));
  }

  function isElementRendered(element) {
    if (!element || element.nodeType !== 1) return false;
    if (element.hidden === true) return false;
    try {
      const rect = element.getBoundingClientRect();
      if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
    } catch {
      // Ignore layout failures.
    }
    try {
      const view = element.ownerDocument && element.ownerDocument.defaultView;
      const style = view && typeof view.getComputedStyle === "function" ? view.getComputedStyle(element) : null;
      if (style && (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse")) {
        return false;
      }
    } catch {
      // Ignore style failures.
    }
    return true;
  }

  function findSaveEventButtonForFieldPosition(svg) {
    let ancestor = svg ? svg.parentElement : null;
    for (let depth = 0; ancestor && depth < 12; depth += 1) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      if (typeof ancestor.querySelectorAll === "function") {
        for (const element of ancestor.querySelectorAll("*")) {
          if (!isButtonElement(element) || !isElementRendered(element)) continue;
          if (isSaveEventButton(element)) return element;
        }
      }
      ancestor = ancestor.parentElement;
    }
    if (document && typeof document.querySelectorAll === "function") {
      for (const element of document.querySelectorAll("*")) {
        if (!isButtonElement(element) || !isElementRendered(element)) continue;
        if (isSaveEventButton(element)) return element;
      }
    }
    return null;
  }

  function scheduleFieldPositionAutoSave(svg) {
    const token = ++fieldPositionAutoSaveToken;
    const start = Date.now();
    lastFieldPositionAutoSaveDebug = { status: "scheduled", timestamp: start };
    const attempt = () => {
      if (token !== fieldPositionAutoSaveToken) return;
      const button = findSaveEventButtonForFieldPosition(svg);
      if (button && !button.disabled && isElementVisible(button)) {
        fieldPositionAutoSaveToken += 1;
        clickElement(button);
        lastFieldPositionAutoSaveDebug = {
          status: "clicked",
          button: summarizeElement(button),
          timestamp: Date.now(),
        };
        return;
      }
      if (Date.now() - start >= 2000) {
        lastFieldPositionAutoSaveDebug = {
          status: button ? "timeout-disabled" : "timeout-no-button",
          button: button ? summarizeElement(button) : null,
          disabled: button ? Boolean(button.disabled) : null,
          timestamp: Date.now(),
        };
        return;
      }
      const schedule = getSetTimeout();
      if (schedule) schedule(attempt, 50);
    };
    const schedule = getSetTimeout();
    if (schedule) schedule(attempt, 50);
    else attempt();
  }

  let duelGroundAutoClickToken = 0;
  let duelClickSequence = 0;
  let lastAerialDuelClickSequence = 0;

  function isDuelEventButton(element) {
    if (!isButtonElement(element)) return false;
    const text = typeof element.textContent === "string" ? element.textContent.trim() : "";
    if (!/^duel$/i.test(text)) return false;
    const title = typeof element.getAttribute === "function" ? element.getAttribute("title") || "" : "";
    return /^duel\b/i.test(title) || (typeof element.getAttribute === "function" && element.getAttribute("aria-pressed") !== null);
  }

  function isDuelTypeButton(element, label) {
    if (!isButtonElement(element)) return false;
    const text = typeof element.textContent === "string" ? element.textContent.trim() : "";
    if (text.toLowerCase() !== label.toLowerCase()) return false;
    return typeof element.getAttribute === "function" && element.getAttribute("aria-pressed") !== null;
  }

  function findDuelTypeButton(duelButton, label) {
    let ancestor = duelButton ? duelButton.parentElement : null;
    for (let depth = 0; ancestor && depth < 12; depth += 1) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      if (typeof ancestor.querySelectorAll === "function") {
        for (const element of ancestor.querySelectorAll("*")) {
          if (!isDuelTypeButton(element, label) || !isElementRendered(element)) continue;
          return element;
        }
      }
      ancestor = ancestor.parentElement;
    }
    return null;
  }

  function scheduleDuelGroundAutoSelect(duelButton) {
    const token = ++duelGroundAutoClickToken;
    const sequence = ++duelClickSequence;
    const start = Date.now();
    const attempt = () => {
      if (token !== duelGroundAutoClickToken) return;
      if (lastAerialDuelClickSequence > sequence) return;
      if (
        typeof duelButton.getAttribute === "function" &&
        duelButton.getAttribute("aria-pressed") !== "true"
      ) {
        return;
      }
      const groundButton = findDuelTypeButton(duelButton, "Ground");
      if (groundButton) {
        if (
          typeof groundButton.getAttribute === "function" &&
          groundButton.getAttribute("aria-pressed") === "true"
        ) {
          return;
        }
        if (!groundButton.disabled && isElementVisible(groundButton)) {
          duelGroundAutoClickToken += 1;
          clickElement(groundButton);
          return;
        }
      }
      if (Date.now() - start >= 2000) return;
      const schedule = getSetTimeout();
      if (schedule) schedule(attempt, 50);
    };
    const schedule = getSetTimeout();
    if (schedule) schedule(attempt, 50);
    else attempt();
  }

  let setPiecePassAutoClickToken = 0;
  let setPieceClickSequence = 0;
  let lastPassesClickSequence = 0;

  function isSetPiecePassButton(element) {
    return isDuelTypeButton(element, "Corner") || isDuelTypeButton(element, "Throw In");
  }

  function schedulePassesAutoSelect(sourceButton) {
    const token = ++setPiecePassAutoClickToken;
    const sequence = ++setPieceClickSequence;
    const start = Date.now();
    const attempt = () => {
      if (token !== setPiecePassAutoClickToken) return;
      if (lastPassesClickSequence > sequence) return;
      if (
        typeof sourceButton.getAttribute === "function" &&
        sourceButton.getAttribute("aria-pressed") !== "true"
      ) {
        return;
      }
      const passesButton = findDuelTypeButton(sourceButton, "Passes");
      if (passesButton) {
        if (
          typeof passesButton.getAttribute === "function" &&
          passesButton.getAttribute("aria-pressed") === "true"
        ) {
          return;
        }
        if (!passesButton.disabled && isElementVisible(passesButton)) {
          setPiecePassAutoClickToken += 1;
          clickElement(passesButton);
          return;
        }
      }
      if (Date.now() - start >= 2000) return;
      const schedule = getSetTimeout();
      if (schedule) schedule(attempt, 50);
    };
    const schedule = getSetTimeout();
    if (schedule) schedule(attempt, 50);
    else attempt();
  }

  function handleClick(event) {
    if (enabled) {
      try {
        const path = typeof event.composedPath === "function" ? event.composedPath() : [];
        let target = path.length > 0 ? path[0] : event.target;
        if (target && target.nodeType === 3) target = target.parentElement;
        let button = null;
        let node = target && target.nodeType === 1 ? target : null;
        for (let depth = 0; node && depth < 4; depth += 1) {
          if (isButtonElement(node)) {
            button = node;
            break;
          }
          node = node.parentElement;
        }
        if (button && isEventPlayButton(button) && !isInsideEventModal(button)) {
          let video = null;
          try {
            video = findActiveVideo();
          } catch {
            video = null;
          }
          setEventAnchor(button);
          refreshEventHighlight(video);
          scheduleRememberEventTimestampForElement(button, video);
        }
        const fieldPositionSvg = findFieldPositionSvg(target);
        if (fieldPositionSvg) scheduleFieldPositionAutoSave(fieldPositionSvg);
        if (button && isDuelEventButton(button)) scheduleDuelGroundAutoSelect(button);
        if (button && isDuelTypeButton(button, "Aerial")) lastAerialDuelClickSequence = ++duelClickSequence;
        if (button && isSetPiecePassButton(button)) schedulePassesAutoSelect(button);
        if (button && isDuelTypeButton(button, "Passes")) lastPassesClickSequence = ++setPieceClickSequence;
      } catch {
        // Anchor tracking, field-position auto-save, and Duel auto-select are best-effort.
      }
    }
    if (!panSuppressClick) return;
    panSuppressClick = false;
    if (isInsideOverlay(event)) return;
    suppressEvent(event);
  }

  function handleDoubleClick(event) {
    if (!enabled || !panModeVideo) return;
    if (!isPanTarget(event, panModeVideo)) return;
    resetPanPosition(panModeVideo);
    suppressEvent(event);
  }

  function registerOverlayVideo(video) {
    if (video) overlayVideos.add(video);
  }

  function unregisterOverlayVideo(video) {
    if (video) overlayVideos.delete(video);
  }

  function getFocusedVideo(doc) {
    let active = doc.activeElement;
    const seen = new Set();

    while (active && !seen.has(active)) {
      seen.add(active);

      if (active.tagName === "VIDEO") return active;

      const activeShadowRoot = getShadowRoot(active);
      if (activeShadowRoot && activeShadowRoot.activeElement) {
        active = activeShadowRoot.activeElement;
        continue;
      }

      if (active.tagName === "IFRAME") {
        let frameDocument = null;
        try {
          frameDocument = active.contentDocument;
        } catch {
          frameDocument = null;
        }
        if (frameDocument && frameDocument.activeElement) {
          active = frameDocument.activeElement;
          continue;
        }
      }

      break;
    }

    return null;
  }

  function getFullscreenVideo(doc) {
    const fullscreenElement = doc.fullscreenElement;
    if (!fullscreenElement) return null;
    if (fullscreenElement.tagName === "VIDEO") return fullscreenElement;

    if (fullscreenElement.tagName === "IFRAME") {
      let frameDocument = null;
      try {
        frameDocument = fullscreenElement.contentDocument;
      } catch {
        frameDocument = null;
      }
      if (frameDocument) {
        const innerVideo = getFullscreenVideo(frameDocument);
        if (innerVideo) return innerVideo;
      }
    }

    const videos = [];
    collectVideos(fullscreenElement, videos, new Set(), new Set());
    return videos[0] || null;
  }

  function findActiveVideo() {
    const videos = [];
    collectVideos(document, videos, new Set(), new Set());
    if (videos.length === 0) return null;

    if (explicitActiveVideo && videos.includes(explicitActiveVideo)) {
      lastActiveVideo = explicitActiveVideo;
      observeFrameRate(explicitActiveVideo);
      return explicitActiveVideo;
    }
    explicitActiveVideo = null;

    const focusedVideo = getFocusedVideo(document);
    const fullscreenVideo = getFullscreenVideo(document);

    let bestVideo = null;
    let bestScore = -Infinity;

    for (const video of videos) {
      let visibleArea = getVisibleArea(video);
      if (visibleArea <= 0) {
        visibleArea = findCanvasFallbackArea(video);
      }
      const isVisible = visibleArea > 0;
      const isFocused = video === focusedVideo;
      const isFullscreen = video === fullscreenVideo;
      const isLastActive = video === lastActiveVideo && isVisible;

      if (!isVisible && !isFocused && !isFullscreen) continue;

      const isPlaying = !isVideoPaused(video);
      let score = Math.min(visibleArea, 999999);
      if (isPlaying) score += 10000000;
      if (isLastActive) score += 1000000;
      if (isFocused) score += 100000000;
      if (isFullscreen) score += 1000000000;

      if (score > bestScore) {
        bestScore = score;
        bestVideo = video;
      }
    }

    if (!bestVideo) {
      if (lastActiveVideo && overlayVideos.has(lastActiveVideo)) {
        bestVideo = lastActiveVideo;
      } else {
        for (const video of videos) {
          if (overlayVideos.has(video)) {
            bestVideo = video;
            break;
          }
        }
      }
    }

    if (bestVideo) {
      lastActiveVideo = bestVideo;
      observeFrameRate(bestVideo);
    }
    return bestVideo;
  }

  function clampFrameRate(fps) {
    if (!Number.isFinite(fps) || fps < MIN_FRAME_RATE || fps > MAX_FRAME_RATE) return null;
    return fps;
  }

  function observeFrameRate(video) {
    if (!video || typeof video.requestVideoFrameCallback !== "function") return;
    if (frameObservers.has(video)) return;
    frameObservers.add(video);

    const onFrame = (now, metadata) => {
      if (!video.isConnected) {
        frameObservers.delete(video);
        return;
      }

      const seekAt = lastSeekAt.get(video) || 0;
      if (Date.now() - seekAt > 300) {
        playbackActivity.set(video, Date.now());
      }

      const mediaTime = metadata && Number.isFinite(metadata.mediaTime) ? metadata.mediaTime : null;
      if (mediaTime !== null) {
        const previous = frameSamples.get(video);
        if (previous && previous.mediaTime !== null) {
          const delta = mediaTime - previous.mediaTime;
          if (delta > 0.001 && delta < 0.5) {
            const instant = clampFrameRate(1 / delta);
            if (instant !== null) {
              const previousFps = frameRates.get(video);
              const next = previousFps ? previousFps * 0.8 + instant * 0.2 : instant;
              frameRates.set(video, clampFrameRate(next) || instant);
            }
          }
        }
        frameSamples.set(video, { mediaTime });
      }

      try {
        video.requestVideoFrameCallback(onFrame);
      } catch {
        frameObservers.delete(video);
      }
    };

    try {
      video.requestVideoFrameCallback(onFrame);
    } catch {
      frameObservers.delete(video);
    }
  }

  function getVideoFrameRate(video) {
    const measured = video ? frameRates.get(video) : null;
    return measured || DEFAULT_FRAME_RATE;
  }

  function rememberVideo(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    const target = path.length > 0 ? path[0] : event.target;
    if (target && target.tagName === "VIDEO") {
      observeFrameRate(target);
      if (event.type === "click") {
        explicitActiveVideo = null;
      }
      if (event.type === "play" || event.type === "playing") {
        playbackStates.set(target, true);
      } else if (event.type === "pause" || event.type === "ended") {
        playbackStates.set(target, false);
      } else if (event.type === "timeupdate") {
        const seekAt = lastSeekAt.get(target) || 0;
        if (Date.now() - seekAt > 300) {
          playbackActivity.set(target, Date.now());
        }
      }
      if (
        playbackRate !== DEFAULT_PLAYBACK_RATE &&
        (event.type === "play" || event.type === "playing" || event.type === "loadeddata")
      ) {
        applyPlaybackRate(target, playbackRate);
      }
      if (event.type !== "loadeddata") lastActiveVideo = target;
      if (
        event.type === "timeupdate" ||
        event.type === "seeking" ||
        event.type === "seeked" ||
        event.type === "loadeddata" ||
        event.type === "play" ||
        event.type === "pause" ||
        event.type === "ended" ||
        event.type === "click"
      ) {
        scheduleEventHighlightRefresh(target);
      }
      if (event.type === "seeking" || event.type === "seeked") {
        preloadEventsForTime(target);
      }
    }
  }

  function seekVideo(video, deltaSeconds) {
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    let targetTime = currentTime + deltaSeconds;

    if (Number.isFinite(video.duration) && video.duration > 0) {
      targetTime = Math.min(Math.max(targetTime, 0), video.duration);
    } else {
      targetTime = Math.max(targetTime, 0);
    }

    try {
      lastSeekAt.set(video, Date.now());
      video.currentTime = targetTime;
    } catch {
      // Live streams and media without a seekable range can reject seeking.
    }
  }

  function seekBy(video, deltaSeconds) {
    if (!video || !Number.isFinite(deltaSeconds)) return;
    seekVideo(video, deltaSeconds);
  }

  function playVideo(video) {
    if (!video) return;
    try {
      playbackStates.set(video, true);
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {});
      }
    } catch {
      // Autoplay policy or an unloaded source can reject playback.
    }
  }

  function pauseVideo(video) {
    if (!video) return;
    try {
      playbackStates.set(video, false);
      video.pause();
    } catch {
      // Ignore players that reject pause().
    }
  }

  function togglePlayback(video) {
    if (video.paused || video.ended) {
      playVideo(video);
    } else {
      pauseVideo(video);
    }
  }

  function stepFrames(video, frameDelta) {
    if (!video || !Number.isFinite(frameDelta)) return;
    if (!isVideoPaused(video)) {
      pauseVideo(video);
    }
    observeFrameRate(video);
    const frameDuration = 1 / getVideoFrameRate(video);
    seekVideo(video, frameDelta * frameDuration);
  }

  function getElementDescriptor(element, includeText = true) {
    if (!element) return "";
    const parts = [];
    const add = (value) => {
      if (typeof value === "string" && value.trim()) parts.push(value.trim());
    };
    if (typeof element.className === "string") add(element.className);
    else if (element.className && typeof element.className.baseVal === "string") add(element.className.baseVal);
    add(element.id);
    if (typeof element.getAttribute === "function") {
      for (const name of [
        "aria-label",
        "aria-description",
        "title",
        "name",
        "role",
        "data-testid",
        "data-test",
        "data-action",
        "data-role",
        "data-type",
        "data-name",
        "data-event",
        "data-event-id",
        "data-event-index",
        "data-chapter",
        "data-marker",
      ]) {
        const value = element.getAttribute(name);
        if (value !== null) {
          if (name.startsWith("data-event") || name === "data-chapter" || name === "data-marker") add(name);
          add(value);
        }
      }
    }
    add(element.title);
    add(element.name);
    add(element.role);
    if (includeText) add(element.textContent);
    return parts.join(" ").toLowerCase();
  }

  function getPanelDescriptor(element) {
    if (!element) return "";
    const parts = [];
    const add = (value) => {
      if (typeof value === "string" && value.trim()) parts.push(value.trim());
    };
    if (typeof element.className === "string") add(element.className);
    else if (element.className && typeof element.className.baseVal === "string") add(element.className.baseVal);
    add(element.id);
    if (typeof element.getAttribute === "function") {
      for (const name of ["aria-label", "title", "role", "data-testid", "data-test", "data-role", "data-type"]) {
        add(element.getAttribute(name));
      }
    }
    add(element.role);
    return parts.join(" ").toLowerCase();
  }

  function findEventPanel(element) {
    let node = element ? element.parentElement : null;
    for (let depth = 0; node && depth < 6; depth += 1) {
      if (node === document.body || node === document.documentElement) break;
      const descriptor = getPanelDescriptor(node);
      if (EVENT_PANEL_PATTERN.test(descriptor)) {
        if (EVENT_ROW_PATTERN.test(descriptor) && !EVENT_PANEL_CONTAINER_PATTERN.test(descriptor)) {
          node = node.parentElement;
          continue;
        }
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function parseTimestampValue(value) {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    if (!text) return null;
    if (/^\d+(?:\.\d+)?$/.test(text)) {
      const numeric = Number(text);
      return Number.isFinite(numeric) ? numeric : null;
    }
    const clock = text.match(/(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:\.(\d+))?/);
    if (clock) {
      const hours = clock[1] ? Number(clock[1]) : 0;
      const minutes = Number(clock[2]);
      const seconds = Number(clock[3]);
      const fraction = clock[4] ? Number(`0.${clock[4]}`) : 0;
      return hours * 3600 + minutes * 60 + seconds + fraction;
    }
    const secondsMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/i);
    if (secondsMatch) return Number(secondsMatch[1]);
    return null;
  }

  function getEventTimestamp(button, panel, row = null) {
    const read = (element) => {
      if (!element) return null;
      if (typeof element.getAttribute === "function") {
        for (const name of EVENT_TIME_ATTRIBUTES) {
          const value = element.getAttribute(name);
          if (value !== null && value !== "") {
            const parsed = parseTimestampValue(value);
            if (parsed !== null) return parsed;
          }
        }
      }
      const ariaLabel = typeof element.getAttribute === "function" ? element.getAttribute("aria-label") : null;
      for (const value of [ariaLabel, element.title, element.textContent]) {
        const parsed = parseTimestampValue(value);
        if (parsed !== null) return parsed;
      }
      return null;
    };

    let node = button;
    for (let depth = 0; node && depth < 4; depth += 1) {
      if (node === panel || node === document.body || node === document.documentElement) break;
      if (node !== button && typeof node.textContent === "string" && node.textContent.length > 500) {
        node = node.parentElement;
        continue;
      }
      const parsed = read(node);
      if (parsed !== null) return parsed;
      if (row && node === row) break;
      node = node.parentElement;
    }
    return null;
  }

  function isElementVisible(element) {
    if (!element || element.nodeType !== 1) return false;
    if (element.hidden === true || element.disabled === true) return false;
    if (typeof element.getAttribute === "function" && element.getAttribute("aria-disabled") === "true") return false;
    try {
      const rect = element.getBoundingClientRect();
      if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
    } catch {
      // Ignore layout failures.
    }
    try {
      const view = element.ownerDocument && element.ownerDocument.defaultView;
      const style = view && typeof view.getComputedStyle === "function" ? view.getComputedStyle(element) : null;
      if (style && (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse")) {
        return false;
      }
    } catch {
      // Ignore style failures.
    }
    return true;
  }

  function isElementActive(element) {
    if (!element || element.nodeType !== 1) return false;
    if (typeof element.getAttribute === "function") {
      const ariaCurrent = element.getAttribute("aria-current");
      if (ariaCurrent && ariaCurrent !== "false") return true;
      if (element.getAttribute("aria-pressed") === "true") return true;
      if (element.getAttribute("aria-selected") === "true") return true;
      for (const name of ["data-active", "data-current", "data-selected", "data-playing"]) {
        const value = element.getAttribute(name);
        if (value !== null && value !== "false" && value !== "0" && value !== "no") return true;
      }
      for (const name of ["data-state", "data-status"]) {
        const value = element.getAttribute(name);
        if (value && /^(active|current|selected|playing|now)$/i.test(value)) return true;
      }
    }
    const className = typeof element.className === "string" ? element.className : "";
    const id = typeof element.id === "string" ? element.id : "";
    const descriptor = `${className} ${id}`;
    if (/(^|[-_\s])(active|current|selected|playing|now)([-_\s]|$)/i.test(descriptor)) return true;
    return false;
  }

  function isCandidateActive(element, panel = null) {
    let node = element;
    for (let depth = 0; node && depth < 4; depth += 1) {
      if (node === document.body || node === document.documentElement || node === panel) break;
      if (isElementActive(node)) return true;
      node = node.parentElement;
    }
    return false;
  }

  function isButtonElement(element) {
    if (!element || element.nodeType !== 1) return false;
    const tagName = element.tagName;
    const role = typeof element.getAttribute === "function" ? element.getAttribute("role") : element.role;
    return tagName === "BUTTON" || tagName === "A" || role === "button" || element.role === "button";
  }

  function chooseClosestButton(candidates, editIndex, indexMap) {
    let best = null;
    let bestScore = Infinity;
    let bestPlay = false;
    for (const candidate of candidates) {
      const index = indexMap.get(candidate);
      if (index === undefined) continue;
      const play = PLAY_MARKER_PATTERN.test(getElementDescriptor(candidate, true));
      const score = Math.abs(index - editIndex) - (play ? 1 : 0);
      if (score < bestScore || (score === bestScore && play && !bestPlay)) {
        bestScore = score;
        best = candidate;
        bestPlay = play;
      }
    }
    return best;
  }

  function findPlayButtonNearEdit(editButton, indexMap) {
    const editIndex = indexMap.get(editButton);
    if (editIndex === undefined) return null;
    let ancestor = editButton.parentElement;
    for (let depth = 0; ancestor && depth < 4; depth += 1) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      const candidates = [];
      if (typeof ancestor.querySelectorAll === "function") {
        for (const element of ancestor.querySelectorAll("*")) {
          if (!isButtonElement(element) || !isElementVisible(element)) continue;
          if (element === editButton) continue;
          const descriptor = getElementDescriptor(element, false);
          if (EDIT_BUTTON_PATTERN.test(descriptor) || DELETE_BUTTON_PATTERN.test(descriptor)) continue;
          candidates.push(element);
        }
      }
      if (candidates.length > 0) {
        const playButton = chooseClosestButton(candidates, editIndex, indexMap);
        if (playButton) {
          const playMarked = PLAY_MARKER_PATTERN.test(getElementDescriptor(playButton, true));
          let hasDelete = false;
          let deleteButton = null;
          if (typeof ancestor.querySelectorAll === "function") {
            for (const element of ancestor.querySelectorAll("*")) {
              if (!isButtonElement(element)) continue;
              if (DELETE_BUTTON_PATTERN.test(getElementDescriptor(element, false))) {
                hasDelete = true;
                deleteButton = element;
                break;
              }
            }
          }
          const rowText = typeof ancestor.textContent === "string" ? ancestor.textContent.trim() : "";
          const rowHasTimestamp = Boolean(rowText && parseTimestampValue(rowText) !== null);
          const panel = findEventPanel(playButton) || findEventPanel(editButton);
          if ((playMarked && (hasDelete || rowHasTimestamp || panel)) || (hasDelete && rowHasTimestamp) || panel) {
            return { playButton, row: ancestor, editButton, deleteButton };
          }
        }
      }
      ancestor = ancestor.parentElement;
    }
    return null;
  }

  function findButtonForCandidate(playButton, row, panel, pattern, excludePattern) {
    const roots = [];
    if (row && row !== panel) roots.push(row);
    let ancestor = playButton ? playButton.parentElement : null;
    for (let depth = 0; ancestor && depth < 4; depth += 1) {
      if (ancestor === document.body || ancestor === document.documentElement || ancestor === panel) break;
      if (!roots.includes(ancestor)) roots.push(ancestor);
      ancestor = ancestor.parentElement;
    }
    for (const root of roots) {
      if (!root || typeof root.querySelectorAll !== "function") continue;
      for (const element of root.querySelectorAll("*")) {
        if (!isButtonElement(element) || !isElementVisible(element)) continue;
        if (element === playButton) continue;
        const descriptor = getElementDescriptor(element, false);
        if (!pattern.test(descriptor)) continue;
        if (excludePattern && excludePattern.test(descriptor)) continue;
        return element;
      }
    }
    return null;
  }

  function findEditButtonForCandidate(playButton, row, panel) {
    return findButtonForCandidate(playButton, row, panel, EDIT_BUTTON_PATTERN, DELETE_BUTTON_PATTERN);
  }

  function findDeleteButtonForCandidate(playButton, row, panel) {
    return findButtonForCandidate(playButton, row, panel, DELETE_BUTTON_PATTERN, EDIT_BUTTON_PATTERN);
  }

  function findEventIndexRow(element) {
    let node = element ? element.parentElement : null;
    for (let depth = 0; node && depth < 6; depth += 1) {
      if (node === document.body || node === document.documentElement) break;
      if (typeof node.getAttribute === "function" && node.getAttribute("data-event-index") !== null) return node;
      node = node.parentElement;
    }
    return null;
  }

  function findEventRowContainer(ancestor, panel) {
    if (!ancestor) return null;
    const text = typeof ancestor.textContent === "string" ? ancestor.textContent.trim() : "";
    if (text && text.length <= 500 && parseTimestampValue(text) !== null) return ancestor;
    const parent = ancestor.parentElement;
    if (parent && parent !== panel && parent !== document.body && parent !== document.documentElement) {
      const parentText = typeof parent.textContent === "string" ? parent.textContent.trim() : "";
      if (parentText && parentText.length <= 500 && parseTimestampValue(parentText) !== null) return parent;
    }
    return ancestor;
  }

  function findActionPlayButtons() {
    if (!document || typeof document.querySelectorAll !== "function") return [];
    const allElements = Array.from(document.querySelectorAll("*"));
    const indexMap = new Map();
    for (let index = 0; index < allElements.length; index += 1) indexMap.set(allElements[index], index);
    const editButtons = [];
    for (const element of allElements) {
      if (!isButtonElement(element) || !isElementVisible(element)) continue;
      if (EDIT_BUTTON_PATTERN.test(getElementDescriptor(element, false))) editButtons.push(element);
    }
    if (editButtons.length === 0) return [];

    const matches = [];
    const seen = new Set();
    for (const editButton of editButtons) {
      const match = findPlayButtonNearEdit(editButton, indexMap);
      if (!match || !match.playButton || seen.has(match.playButton)) continue;
      if (!isElementVisible(match.playButton)) continue;
      const controlDescriptor = getElementDescriptor(match.playButton, false);
      if (EXCLUDED_EVENT_BUTTON_PATTERN.test(controlDescriptor)) continue;
      if (EDIT_BUTTON_PATTERN.test(controlDescriptor) || DELETE_BUTTON_PATTERN.test(controlDescriptor)) continue;
      seen.add(match.playButton);
      const panel = findEventPanel(match.playButton) || findEventPanel(editButton);
      const playRow = findEventIndexRow(match.playButton) || match.row;
      const playMarked = PLAY_MARKER_PATTERN.test(getElementDescriptor(match.playButton, true));
      const playTimestamp = getEventTimestamp(match.playButton, panel, playRow);
      if (!playMarked && playTimestamp === null && !findEventIndexRow(match.playButton)) continue;
      matches.push({
        element: match.playButton,
        row: findEventRowContainer(match.row, panel),
        editButton: match.editButton,
        deleteButton: match.deleteButton,
      });
    }
    matches.sort((a, b) => (indexMap.get(a.element) || 0) - (indexMap.get(b.element) || 0));
    return matches;
  }

  function isRowActive(row, panel = null) {
    if (!row) return false;
    let node = row;
    for (let depth = 0; node && depth < 3; depth += 1) {
      if (node === document.body || node === document.documentElement || node === panel) break;
      if (isElementActive(node)) return true;
      node = node.parentElement;
    }
    if (typeof row.querySelectorAll === "function") {
      for (const element of row.querySelectorAll("*")) {
        if (isElementActive(element)) return true;
      }
    }
    return false;
  }

  function isEventPlayButton(button) {
    if (!button || button.nodeType !== 1) return false;
    if (!isElementVisible(button)) return false;
    const controlDescriptor = getElementDescriptor(button, false);
    if (EXCLUDED_EVENT_BUTTON_PATTERN.test(controlDescriptor)) return false;
    const text = typeof button.textContent === "string" ? button.textContent.trim() : "";
    if (/^(play|pause)\s+all$/i.test(text)) return false;
    if (UTILITY_TEXT_PATTERN.test(text)) return false;
    const descriptor = getElementDescriptor(button, true);
    const panel = findEventPanel(button);
    const eventIndexRow = findEventIndexRow(button);
    const timestamp = getEventTimestamp(button, panel, eventIndexRow);
    const eventMarker = EVENT_MARKER_PATTERN.test(descriptor);
    const playMarker = PLAY_MARKER_PATTERN.test(descriptor);
    const strongEventControl =
      playMarker || EVENT_CONTROL_PATTERN.test(controlDescriptor) || /data-(?:event|chapter|marker)/.test(controlDescriptor);
    if (!strongEventControl) {
      if (UTILITY_TEXT_PATTERN.test(text)) return false;
      if (/^(events?|chapters?|timeline|markers?|transcript|playlist|segments?|highlights?|bookmarks?|cues?)$/i.test(text)) return false;
    }
    if (panel) {
      if (NAVIGATION_BUTTON_PATTERN.test(controlDescriptor)) return false;
      if (!strongEventControl && /^(next|previous|prev|back|forward|page\s+\d+)$/i.test(text)) return false;
      return true;
    }
    if (eventIndexRow) {
      return playMarker || (eventMarker && strongEventControl);
    }
    if (timestamp !== null) return true;
    if (eventMarker && strongEventControl) return true;
    return false;
  }

  function getEventTimestampKey(row, element) {
    if (row && typeof row.getAttribute === "function") {
      const rowIndex = row.getAttribute("data-event-index");
      if (rowIndex !== null && rowIndex !== undefined && rowIndex !== "") return `row:${rowIndex}`;
    }
    return element || null;
  }

  function getLearnedEventTimestamp(row, element, parsedTimestamp) {
    const key = getEventTimestampKey(row, element);
    if (!key) return parsedTimestamp;
    const record = learnedEventTimestamps.get(key);
    if (!record) return parsedTimestamp;
    if (record.parsedTimestamp !== parsedTimestamp) {
      learnedEventTimestamps.delete(key);
      return parsedTimestamp;
    }
    return record.timestamp;
  }

  function isTimeNearAnyEventTimestamp(candidates, time) {
    for (const candidate of candidates) {
      const timestamp = candidate.displayTimestamp !== undefined ? candidate.displayTimestamp : candidate.timestamp;
      if (timestamp !== null && Math.abs(timestamp - time) <= EVENT_CURRENT_ROW_TOLERANCE) return true;
    }
    return false;
  }

  function rememberEventTimestampForCandidate(candidate, video) {
    if (!candidate || !video || !Number.isFinite(video.currentTime)) return;
    const key = getEventTimestampKey(candidate.row, candidate.element);
    if (!key) return;
    const parsedTimestamp = candidate.displayTimestamp !== undefined ? candidate.displayTimestamp : candidate.timestamp;
    const afterTime = video.currentTime;
    if (parsedTimestamp !== null && Math.abs(afterTime - parsedTimestamp) <= EVENT_CURRENT_ROW_TOLERANCE) return;
    if (isTimeNearAnyEventTimestamp(getEventCandidates(), afterTime)) return;
    learnedEventTimestamps.set(key, { timestamp: afterTime, parsedTimestamp });
  }

  function scheduleRememberEventTimestampForElement(element, video) {
    if (!element || !video || !Number.isFinite(video.currentTime)) return;
    const schedule = getSetTimeout();
    const record = () => {
      if (!video || !Number.isFinite(video.currentTime)) return;
      const row = findEventIndexRow(element);
      const panel = findEventPanel(element);
      const parsedTimestamp = getEventTimestamp(element, panel, row);
      if (parsedTimestamp !== null && Math.abs(video.currentTime - parsedTimestamp) <= EVENT_CURRENT_ROW_TOLERANCE) return;
      if (isTimeNearAnyEventTimestamp(getEventCandidates(), video.currentTime)) return;
      const key = getEventTimestampKey(row, element);
      if (!key) return;
      learnedEventTimestamps.set(key, { timestamp: video.currentTime, parsedTimestamp });
      refreshEventHighlight(video);
    };
    if (schedule) schedule(record, 80);
    else record();
  }

  function getEventCandidates() {
    const candidates = [];
    if (!document || typeof document.querySelectorAll !== "function") return candidates;
    const allElements = Array.from(document.querySelectorAll("*"));
    const indexMap = new Map();
    for (let index = 0; index < allElements.length; index += 1) indexMap.set(allElements[index], index);
    const eventModal = findEventModalContainer(allElements);

    const actionPlays = findActionPlayButtons();
    const structuralElements = new Set(actionPlays.map((match) => match.element));
    const structuralRows = actionPlays.map((match) => match.row).filter(Boolean);
    for (const match of actionPlays) {
      if (eventModal && isDescendantOf(match.element, eventModal)) continue;
      const panel = findEventPanel(match.element);
      const row = findEventIndexRow(match.element) || match.row;
      const parsedTimestamp = getEventTimestamp(match.element, panel, row);
      candidates.push({
        element: match.element,
        panel,
        row,
        timestamp: getLearnedEventTimestamp(row, match.element, parsedTimestamp),
        displayTimestamp: parsedTimestamp,
        editButton: match.editButton || findEditButtonForCandidate(match.element, row, panel),
        deleteButton: match.deleteButton || findDeleteButtonForCandidate(match.element, row, panel),
      });
    }

    for (const element of allElements) {
      if (!isButtonElement(element)) continue;
      if (structuralElements.has(element)) continue;
      if (eventModal && isDescendantOf(element, eventModal)) continue;
      if (!isEventPlayButton(element)) continue;
      const panel = findEventPanel(element);
      const row = findEventIndexRow(element) || findEventRowContainer(element.parentElement, panel);
      const candidateRow = row && row !== panel ? row : null;
      const overlapsStructuralRow = structuralRows.some(
        (structuralRow) =>
          structuralRow === candidateRow ||
          (candidateRow && typeof structuralRow.contains === "function" && structuralRow.contains(candidateRow)) ||
          (candidateRow && typeof candidateRow.contains === "function" && candidateRow.contains(structuralRow))
      );
      if (overlapsStructuralRow) continue;
      const parsedTimestamp = getEventTimestamp(element, panel, candidateRow);
      candidates.push({
        element,
        panel,
        row: candidateRow,
        timestamp: getLearnedEventTimestamp(candidateRow, element, parsedTimestamp),
        displayTimestamp: parsedTimestamp,
        editButton: findEditButtonForCandidate(element, candidateRow, panel),
        deleteButton: findDeleteButtonForCandidate(element, candidateRow, panel),
      });
    }

    candidates.sort((a, b) => (indexMap.get(a.element) || 0) - (indexMap.get(b.element) || 0));
    if (candidates.length <= 1) return candidates;

    const groups = new Map();
    for (const candidate of candidates) {
      const key = candidate.panel || null;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(candidate);
    }
    if (groups.size <= 1) return candidates;
    for (const group of groups.values()) {
      if (
        group.some(
          (candidate) =>
            isCandidateActive(candidate.element, candidate.panel) || isRowActive(candidate.row, candidate.panel)
        )
      ) {
        return group;
      }
    }
    let largest = [];
    for (const group of groups.values()) {
      if (group.length > largest.length) largest = group;
    }
    return largest;
  }

  function setEventAnchor(element) {
    if (!element) return;
    const row = findEventIndexRow(element);
    const rowIndex = row && typeof row.getAttribute === "function" ? row.getAttribute("data-event-index") : null;
    lastEventAnchor = { element, rowIndex, at: Date.now() };
  }

  function findAnchorIndex(candidates) {
    if (!lastEventAnchor) return -1;
    let index = candidates.findIndex((candidate) => candidate.element === lastEventAnchor.element);
    if (index >= 0) return index;
    if (lastEventAnchor.rowIndex !== null && lastEventAnchor.rowIndex !== undefined) {
      index = candidates.findIndex(
        (candidate) =>
          candidate.row &&
          typeof candidate.row.getAttribute === "function" &&
          candidate.row.getAttribute("data-event-index") === lastEventAnchor.rowIndex
      );
    }
    return index;
  }

  function getControlText(element) {
    if (!element) return "";
    const parts = [];
    if (typeof element.textContent === "string") parts.push(element.textContent);
    if (typeof element.title === "string") parts.push(element.title);
    if (typeof element.getAttribute === "function") {
      for (const name of ["aria-label", "title"]) {
        const value = element.getAttribute(name);
        if (value) parts.push(value);
      }
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  }

  function isDescendantOf(element, ancestor) {
    let node = element;
    for (let depth = 0; node && depth < 12; depth += 1) {
      if (node === ancestor) return true;
      node = node.parentElement;
    }
    return false;
  }

  function findLoadMoreButton(candidates) {
    if (!document || typeof document.querySelectorAll !== "function") return null;
    const matches = [];
    for (const element of Array.from(document.querySelectorAll("*"))) {
      if (!isButtonElement(element) || !isElementVisible(element)) continue;
      const text = getControlText(element);
      if (!LOAD_MORE_EVENTS_PATTERN.test(text)) continue;
      matches.push({ element, text });
    }
    if (matches.length === 0) return null;
    const eventMatches = matches.filter((entry) => /\bevents?\b/i.test(entry.text));
    const pool = eventMatches.length > 0 ? eventMatches : matches;
    if (candidates && candidates.length > 0) {
      const last = candidates[candidates.length - 1];
      let container = last.row || last.panel || last.element;
      for (let depth = 0; container && depth < 8; depth += 1) {
        if (container === document.body || container === document.documentElement) break;
        const match = pool.find((entry) => isDescendantOf(entry.element, container));
        if (match) return match.element;
        container = container.parentElement;
      }
    }
    return pool[0].element;
  }

  function getSetTimeout() {
    if (typeof setTimeout === "function") return setTimeout;
    if (typeof window !== "undefined" && typeof window.setTimeout === "function") return window.setTimeout.bind(window);
    return null;
  }

  function getClearTimeout() {
    if (typeof clearTimeout === "function") return clearTimeout;
    if (typeof window !== "undefined" && typeof window.clearTimeout === "function") return window.clearTimeout.bind(window);
    return null;
  }

  function clearPendingEventLoad() {
    const pending = pendingEventLoad;
    pendingEventLoad = null;
    if (!pending) return;
    if (pending.timerId !== null && pending.timerId !== undefined) {
      const cancel = getClearTimeout();
      if (cancel) {
        try {
          cancel(pending.timerId);
        } catch {
          // Ignore timer cancellation failures.
        }
      }
    }
    if (pending.observer && typeof pending.observer.disconnect === "function") {
      try {
        pending.observer.disconnect();
      } catch {
        // Ignore observer cleanup failures.
      }
    }
  }

  function completePendingEventLoad(pending) {
    if (!pending || pendingEventLoad !== pending) return false;
    const candidates = getEventCandidates();
    if (candidates.length <= pending.previousCount) return false;
    clearPendingEventLoad();
    const direction = pending.direction || 0;
    const hasTimestamps = hasEventTimestamps(candidates);
    if (hasTimestamps && needsMoreEventsForNavigation(candidates, pending.video, direction)) {
      const nextBatch = (pending.batchCount || 0) + 1;
      if (nextBatch <= LOAD_MORE_MAX_BATCHES && startEventLoadMore(pending.video, candidates, nextBatch, direction)) {
        return true;
      }
      if (direction === 0) {
        lastEventLoadMoreDebug = {
          status: "completed",
          previousCount: pending.previousCount,
          candidateCount: candidates.length,
          targetIndex: -1,
          timestamp: Date.now(),
        };
        refreshEventHighlight(pending.video);
        return true;
      }
      if (direction > 0) {
        lastEventNavigationDebug = {
          direction,
          activeIndex: getActiveEventIndex(candidates, pending.video),
          targetIndex: -1,
          candidateCount: candidates.length,
          clicked: null,
          loadedMore: true,
          timestamp: Date.now(),
        };
        lastEventLoadMoreDebug = {
          status: "completed",
          previousCount: pending.previousCount,
          candidateCount: candidates.length,
          targetIndex: -1,
          timestamp: Date.now(),
        };
        return true;
      }
    }
    if (direction === 0) {
      lastEventLoadMoreDebug = {
        status: "completed",
        previousCount: pending.previousCount,
        candidateCount: candidates.length,
        targetIndex: -1,
        timestamp: Date.now(),
      };
      refreshEventHighlight(pending.video);
      return true;
    }
    let targetIndex = getEventNavigationTargetIndex(candidates, pending.video, direction);
    if (targetIndex === null || targetIndex < 0 || targetIndex >= candidates.length) {
      if (hasTimestamps) {
        lastEventNavigationDebug = {
          direction,
          activeIndex: getActiveEventIndex(candidates, pending.video),
          targetIndex: -1,
          candidateCount: candidates.length,
          clicked: null,
          loadedMore: true,
          timestamp: Date.now(),
        };
        lastEventLoadMoreDebug = {
          status: "completed",
          previousCount: pending.previousCount,
          candidateCount: candidates.length,
          targetIndex: -1,
          timestamp: Date.now(),
        };
        return true;
      }
      targetIndex = findAnchorIndex(candidates);
      if (targetIndex >= 0) targetIndex += direction;
    }
    if (targetIndex < 0 || targetIndex >= candidates.length) targetIndex = pending.previousCount;
    if (targetIndex < 0 || targetIndex >= candidates.length) return false;
    const activeIndex = getActiveEventIndex(candidates, pending.video);
    const clickedElement = candidates[targetIndex].element;
    setEventAnchor(clickedElement);
    clickElement(clickedElement);
    refreshEventHighlight(pending.video);
    lastEventNavigationDebug = {
      direction,
      activeIndex,
      targetIndex,
      candidateCount: candidates.length,
      clicked: summarizeElement(clickedElement),
      loadedMore: true,
      timestamp: Date.now(),
    };
    lastEventLoadMoreDebug = {
      status: "completed",
      previousCount: pending.previousCount,
      candidateCount: candidates.length,
      targetIndex,
      timestamp: Date.now(),
    };
    return true;
  }

  function scheduleEventLoadPoll(pending) {
    if (!pending || pendingEventLoad !== pending) return;
    const schedule = getSetTimeout();
    if (!schedule) {
      clearPendingEventLoad();
      return;
    }
    pending.timerId = schedule(() => {
      pending.timerId = null;
      if (pendingEventLoad !== pending) return;
      if (completePendingEventLoad(pending)) return;
      pending.attempts += 1;
      if (pending.attempts >= LOAD_MORE_MAX_ATTEMPTS) {
        lastEventLoadMoreDebug = {
          status: "timeout",
          previousCount: pending.previousCount,
          candidateCount: getEventCandidates().length,
          timestamp: Date.now(),
        };
        clearPendingEventLoad();
        return;
      }
      scheduleEventLoadPoll(pending);
    }, LOAD_MORE_POLL_INTERVAL_MS);
  }

  function observePendingEventLoad(pending) {
    if (!pending || pendingEventLoad !== pending) return;
    if (typeof MutationObserver !== "function") return;
    try {
      const target = document.body || document.documentElement;
      if (!target) return;
      const observer = new MutationObserver(() => {
        if (pendingEventLoad !== pending) return;
        completePendingEventLoad(pending);
      });
      observer.observe(target, { childList: true, subtree: true });
      pending.observer = observer;
    } catch {
      // Polling remains the fallback.
    }
  }

  function startEventLoadMore(video, candidates, batchCount = 0, direction = 0) {
    if (pendingEventLoad) return true;
    const button = findLoadMoreButton(candidates);
    if (!button) return false;
    const lastCandidate = candidates[candidates.length - 1];
    if (lastCandidate) setEventAnchor(lastCandidate.element);
    const pending = {
      video,
      previousCount: candidates.length,
      attempts: 0,
      batchCount,
      direction,
      timerId: null,
      observer: null,
    };
    pendingEventLoad = pending;
    lastEventLoadMoreDebug = {
      status: "clicked",
      previousCount: candidates.length,
      button: summarizeElement(button),
      timestamp: Date.now(),
    };
    const clicked = clickElement(button);
    if (!clicked) {
      clearPendingEventLoad();
      lastEventLoadMoreDebug = {
        status: "click-failed",
        previousCount: candidates.length,
        button: summarizeElement(button),
        timestamp: Date.now(),
      };
      return false;
    }
    if (completePendingEventLoad(pending)) return true;
    observePendingEventLoad(pending);
    scheduleEventLoadPoll(pending);
    return true;
  }

  function getCurrentEventContext(candidates, video) {
    const currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    let currentTimestamp = null;
    for (let index = 0; index < candidates.length; index += 1) {
      const timestamp = candidates[index].timestamp;
      if (timestamp !== null && timestamp <= currentTime + EVENT_TIME_EPSILON) {
        if (currentTimestamp === null || timestamp > currentTimestamp) currentTimestamp = timestamp;
      }
    }
    if (currentTimestamp === null) return null;
    let firstIndex = -1;
    let lastIndex = -1;
    for (let index = 0; index < candidates.length; index += 1) {
      if (candidates[index].timestamp === currentTimestamp) {
        if (firstIndex < 0) firstIndex = index;
        lastIndex = index;
      }
    }
    if (firstIndex < 0) return null;
    const elapsed = Math.max(0, currentTime - currentTimestamp);
    const onCurrentRow = elapsed < EVENT_CURRENT_ROW_TOLERANCE;
    let currentIndex = firstIndex;
    if (onCurrentRow) {
      const anchorIndex = findAnchorIndex(candidates);
      if (
        anchorIndex >= firstIndex &&
        anchorIndex <= lastIndex &&
        candidates[anchorIndex].timestamp === currentTimestamp
      ) {
        currentIndex = anchorIndex;
      } else {
        for (let index = firstIndex; index <= lastIndex; index += 1) {
          const candidate = candidates[index];
          if (isCandidateActive(candidate.element, candidate.panel) || isRowActive(candidate.row, candidate.panel)) {
            currentIndex = index;
            break;
          }
        }
      }
    } else {
      currentIndex = lastIndex;
    }
    return { currentTimestamp, firstIndex, lastIndex, onCurrentRow, currentIndex };
  }

  function getActiveEventIndex(candidates, video) {
    if (hasEventTimestamps(candidates)) {
      const context = getCurrentEventContext(candidates, video);
      return context ? context.currentIndex : -1;
    }
    const anchorIndex = findAnchorIndex(candidates);
    const anchorCandidate = anchorIndex >= 0 ? candidates[anchorIndex] : null;
    if (anchorCandidate) {
      const anchorRecent = lastEventAnchor && Date.now() - lastEventAnchor.at <= EVENT_ANCHOR_RECENT_MS;
      if (anchorRecent) return anchorIndex;
    }
    const activeIndices = [];
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (isCandidateActive(candidate.element, candidate.panel) || isRowActive(candidate.row, candidate.panel)) {
        activeIndices.push(index);
      }
    }
    if (activeIndices.length > 0) return activeIndices[0];
    return -1;
  }

  function getEventNavigationTargetIndex(candidates, video, direction) {
    const anchorIndex = findAnchorIndex(candidates);
    const anchorCandidate = anchorIndex >= 0 ? candidates[anchorIndex] : null;
    if (anchorCandidate) {
      const anchorTimestamp = anchorCandidate.timestamp;
      const anchorRecent = lastEventAnchor && Date.now() - lastEventAnchor.at <= EVENT_ANCHOR_RECENT_MS;
      if (anchorTimestamp === null && anchorRecent) {
        const target = anchorIndex + direction;
        return target >= 0 && target < candidates.length ? target : null;
      }
    }
    if (hasEventTimestamps(candidates)) {
      const context = getCurrentEventContext(candidates, video);
      if (!context) return direction > 0 ? 0 : null;
      if (context.onCurrentRow) {
        const target = context.currentIndex + direction;
        return target >= 0 && target < candidates.length ? target : null;
      }
      if (direction > 0) {
        const target = context.lastIndex + 1;
        return target < candidates.length ? target : null;
      }
      return context.lastIndex;
    }
    const activeIndex = getActiveEventIndex(candidates, video);
    if (direction > 0) {
      if (activeIndex < 0) return 0;
      const target = activeIndex + 1;
      return target < candidates.length ? target : null;
    }
    if (activeIndex < 0) return null;
    const target = activeIndex - 1;
    return target >= 0 ? target : null;
  }

  function hasEventTimestamps(candidates) {
    for (let index = 0; index < candidates.length; index += 1) {
      if (candidates[index].timestamp !== null) return true;
    }
    return false;
  }

  function getLastEventTimestamp(candidates) {
    let last = null;
    for (let index = 0; index < candidates.length; index += 1) {
      const timestamp = candidates[index].timestamp;
      if (timestamp !== null && (last === null || timestamp > last)) last = timestamp;
    }
    return last;
  }

  function needsMoreEventsForNavigation(candidates, video, direction) {
    if (!hasEventTimestamps(candidates)) return false;
    const currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const lastTimestamp = getLastEventTimestamp(candidates);
    if (lastTimestamp === null) return false;
    if (direction > 0) return getEventNavigationTargetIndex(candidates, video, 1) === null;
    return currentTime > lastTimestamp + EVENT_CURRENT_ROW_TOLERANCE;
  }

  function preloadEventsForTime(video) {
    if (!enabled || !video || pendingEventLoad) return;
    const candidates = getEventCandidates();
    if (candidates.length === 0 || !hasEventTimestamps(candidates)) return;
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const lastTimestamp = getLastEventTimestamp(candidates);
    if (lastTimestamp === null) return;
    if (currentTime <= lastTimestamp + EVENT_CURRENT_ROW_TOLERANCE) return;
    startEventLoadMore(video, candidates, 0, 0);
  }

  function addElementClass(element, className) {
    if (!element) return;
    if (element.classList && typeof element.classList.add === "function") {
      element.classList.add(className);
      return;
    }
    const current = typeof element.className === "string" ? element.className : "";
    const parts = current.split(/\s+/).filter(Boolean);
    if (!parts.includes(className)) {
      parts.push(className);
      element.className = parts.join(" ");
    }
  }

  function removeElementClass(element, className) {
    if (!element) return;
    if (element.classList && typeof element.classList.remove === "function") {
      element.classList.remove(className);
      return;
    }
    const current = typeof element.className === "string" ? element.className : "";
    if (!current) return;
    const parts = current.split(/\s+/).filter((part) => part && part !== className);
    element.className = parts.join(" ");
  }

  function getCandidateHighlightRow(candidate) {
    if (!candidate) return null;
    if (candidate.row) return candidate.row;
    if (candidate.element && candidate.element.parentElement) return candidate.element.parentElement;
    return candidate.element || null;
  }

  function isTimestampLabel(text) {
    return /^\d{1,2}:\d{2}(?::\d{2})?$/.test(String(text).trim());
  }

  function getEventDescription(candidate) {
    if (!candidate) return "";
    const row = candidate.row || (candidate.element && candidate.element.parentElement) || candidate.element;
    if (!row) return "";
    const parts = [];
    const visit = (node) => {
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName;
      if (
        tag === "BUTTON" ||
        tag === "SVG" ||
        tag === "PATH" ||
        tag === "POLYGON" ||
        tag === "CIRCLE" ||
        tag === "LINE" ||
        tag === "POLYLINE" ||
        tag === "RECT"
      ) {
        return;
      }
      if (typeof node.getAttribute === "function" && node.getAttribute("aria-hidden") === "true") return;
      const children = Array.isArray(node.children) ? node.children : [];
      if (children.length === 0) {
        const text = typeof node.textContent === "string" ? node.textContent.trim() : "";
        if (text && !isTimestampLabel(text)) parts.push(text);
        return;
      }
      for (const child of children) visit(child);
    };
    visit(row);
    if (parts.length > 0) return parts.join(" ").replace(/\s+/g, " ").trim();
    const fallback = typeof row.textContent === "string" ? row.textContent.replace(/\s+/g, " ").trim() : "";
    if (!fallback) return "";
    return fallback
      .split(" ")
      .filter((part) => part && !isTimestampLabel(part))
      .join(" ")
      .trim();
  }

  function formatEventTimestamp(seconds) {
    if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "";
    const total = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const ss = String(secs).padStart(2, "0");
    if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
    return `${minutes}:${ss}`;
  }

  function ensureActionStack() {
    if (actionStack && actionStack.parentElement) return actionStack;
    const doc = document;
    if (!doc || typeof doc.createElement !== "function") return null;
    const root = doc.body || doc.documentElement || doc.root;
    if (!root) return null;
    const stack = doc.createElement("div");
    stack.className = "cvc-action-stack";
    stack.setAttribute("role", "status");
    stack.setAttribute("aria-live", "polite");
    stack.hidden = true;
    const makeItem = (slot) => {
      const item = doc.createElement("div");
      item.className = `cvc-action-stack-item cvc-action-stack-${slot}`;
      const description = doc.createElement("span");
      description.className = "cvc-action-stack-description";
      const timestamp = doc.createElement("span");
      timestamp.className = "cvc-action-stack-timestamp";
      item.appendChild(description);
      item.appendChild(timestamp);
      stack.appendChild(item);
      return { root: item, description, timestamp };
    };
    const items = {
      prev: makeItem("prev"),
      present: makeItem("present"),
      next: makeItem("next"),
    };
    root.appendChild(stack);
    actionStack = stack;
    actionStackItems = items;
    return stack;
  }

  function hideActionStack() {
    if (!actionStack) return;
    actionStack.hidden = true;
  }

  function setActionStackItem(item, candidate) {
    if (!item) return;
    const description = candidate ? getEventDescription(candidate) : "";
    item.description.textContent = description;
    const displayTimestamp =
      candidate && candidate.displayTimestamp !== undefined ? candidate.displayTimestamp : candidate ? candidate.timestamp : null;
    const timestamp = candidate ? formatEventTimestamp(displayTimestamp) : "";
    item.timestamp.textContent = timestamp;
    item.timestamp.hidden = !timestamp;
  }

  function isAtExactEventTimestamp(candidate, currentTime) {
    if (!candidate || candidate.timestamp === null) return false;
    const elapsed = currentTime - candidate.timestamp;
    return elapsed >= -EVENT_TIME_EPSILON && elapsed < EVENT_CURRENT_ROW_TOLERANCE;
  }

  function setActionStackItemStyle(item, { translateY, opacity, blur, scale }) {
    if (!item || !item.root || !item.root.style) return;
    const style = item.root.style;
    style.setProperty("transform", `translateY(${translateY.toFixed(2)}px) scale(${scale.toFixed(3)})`, "important");
    style.setProperty("opacity", opacity.toFixed(3), "important");
    style.setProperty("filter", `blur(${blur.toFixed(2)}px)`, "important");
  }

  function scheduleActionStackFrame(video) {
    if (!enabled || !video || video.paused || video.ended) return;
    if (actionStackRafId !== null) return;
    const raf =
      typeof requestAnimationFrame === "function"
        ? requestAnimationFrame
        : typeof window !== "undefined" && typeof window.requestAnimationFrame === "function"
          ? window.requestAnimationFrame.bind(window)
          : null;
    if (!raf) return;
    actionStackRafId = raf(() => {
      actionStackRafId = null;
      if (!enabled) return;
      updateActionStack(video);
    });
  }

  function updateActionStack(video, candidates = null, activeIndex = null) {
    if (!enabled) {
      hideActionStack();
      return;
    }
    let list = candidates;
    if (list) {
      actionStackCandidates = list;
    } else if (
      actionStackCandidates &&
      actionStackCandidates.length > 0 &&
      actionStackCandidates.every((candidate) => !candidate.element || candidate.element.isConnected !== false)
    ) {
      list = actionStackCandidates;
    } else {
      list = getEventCandidates();
      actionStackCandidates = list;
    }
    if (list.length === 0) {
      hideActionStack();
      return;
    }
    const stack = ensureActionStack();
    if (!stack || !actionStackItems) return;
    const currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const playing = !!(video && !video.paused && !video.ended);
    const clampProgress = (value) => {
      if (value < 0) return 0;
      if (value > 1) return 1;
      return value;
    };
    const settledPrevStyle = { translateY: 0, opacity: 0.55, blur: 0.7, scale: 1 };
    const settledNextStyle = { translateY: 0, opacity: 0.55, blur: 0.7, scale: 1 };
    let previousCandidate = null;
    let presentCandidate = null;
    let nextCandidate = null;
    let previousStyle = settledPrevStyle;
    let presentStyle = { translateY: 0, opacity: 1, blur: 0, scale: 1 };
    let nextStyle = settledNextStyle;
    let highlighted = false;

    if (!hasEventTimestamps(list)) {
      const currentIndex = activeIndex === null ? getActiveEventIndex(list, video) : activeIndex;
      const presentIndex = currentIndex >= 0 ? currentIndex : -1;
      const previousIndex = presentIndex > 0 ? presentIndex - 1 : -1;
      let nextIndex = presentIndex >= 0 ? presentIndex + 1 : 0;
      if (nextIndex >= list.length) nextIndex = -1;
      previousCandidate = previousIndex >= 0 ? list[previousIndex] : null;
      presentCandidate = presentIndex >= 0 ? list[presentIndex] : null;
      nextCandidate = nextIndex >= 0 ? list[nextIndex] : null;
      highlighted = isAtExactEventTimestamp(presentCandidate, currentTime);
      presentStyle = {
        translateY: 0,
        opacity: highlighted ? 1 : 0.85,
        blur: 0,
        scale: highlighted ? 1.03 : 1,
      };
    } else {
      const context = getCurrentEventContext(list, video);
      const onCurrentRow = !!(context && context.onCurrentRow);
      const currentIndex = onCurrentRow ? context.currentIndex : -1;
      const lastOccurredIndex = context && !onCurrentRow ? context.lastIndex : -1;
      const currentCandidate = currentIndex >= 0 ? list[currentIndex] : null;
      const lastOccurredCandidate = lastOccurredIndex >= 0 ? list[lastOccurredIndex] : null;

      if (currentCandidate) {
        const previousIndex = currentIndex - 1;
        previousCandidate = previousIndex >= 0 ? list[previousIndex] : null;
        presentCandidate = currentCandidate;
        highlighted = isAtExactEventTimestamp(currentCandidate, currentTime);
        const progress = playing && currentCandidate.timestamp !== null
          ? clampProgress((currentTime - currentCandidate.timestamp) / ACTION_STACK_TRANSITION_SECONDS)
          : 1;
        if (progress < 1) {
          presentStyle = {
            translateY: ACTION_STACK_STEP_PX * (1 - progress),
            opacity: 0.55 + 0.45 * progress,
            blur: 0.7 * (1 - progress),
            scale: 1,
          };
          nextCandidate = null;
        } else {
          presentStyle = {
            translateY: 0,
            opacity: highlighted ? 1 : 0.85,
            blur: 0,
            scale: highlighted ? 1.03 : 1,
          };
          const nextIndex = currentIndex + 1;
          nextCandidate = nextIndex < list.length ? list[nextIndex] : null;
        }
      } else if (lastOccurredCandidate) {
        const oldPreviousIndex = lastOccurredIndex - 1;
        const oldPreviousCandidate = oldPreviousIndex >= 0 ? list[oldPreviousIndex] : null;
        const nextIndex = lastOccurredIndex + 1;
        nextCandidate = nextIndex < list.length ? list[nextIndex] : null;
        const progress = playing && lastOccurredCandidate.timestamp !== null
          ? clampProgress(
              (currentTime - (lastOccurredCandidate.timestamp + EVENT_CURRENT_ROW_TOLERANCE)) /
                ACTION_STACK_TRANSITION_SECONDS
            )
          : 1;
        if (progress < 1) {
          previousCandidate = oldPreviousCandidate;
          presentCandidate = lastOccurredCandidate;
          previousStyle = {
            translateY: -ACTION_STACK_STEP_PX * progress,
            opacity: 0.55 * (1 - progress),
            blur: 0.7 + progress * 0.6,
            scale: 1,
          };
          presentStyle = {
            translateY: -ACTION_STACK_STEP_PX * progress,
            opacity: 0.85 - 0.3 * progress,
            blur: 0.7 * progress,
            scale: 1,
          };
        } else {
          previousCandidate = lastOccurredCandidate;
          presentCandidate = null;
        }
      } else {
        nextCandidate = list[0] || null;
      }
    }

    if (!previousCandidate && !presentCandidate && !nextCandidate) {
      hideActionStack();
      return;
    }
    setActionStackItem(actionStackItems.prev, previousCandidate);
    setActionStackItem(actionStackItems.present, presentCandidate);
    setActionStackItem(actionStackItems.next, nextCandidate);
    if (highlighted && presentCandidate) {
      addElementClass(actionStackItems.present.root, "is-highlighted");
    } else {
      removeElementClass(actionStackItems.present.root, "is-highlighted");
    }
    setActionStackItemStyle(actionStackItems.prev, previousStyle);
    setActionStackItemStyle(actionStackItems.present, presentStyle);
    setActionStackItemStyle(actionStackItems.next, nextStyle);
    stack.hidden = false;
    scheduleActionStackFrame(video);
  }

  function clearEventHighlight() {
    for (const row of Array.from(highlightedEventRows)) {
      removeElementClass(row, EVENT_ROW_HIGHLIGHT_CLASS);
      highlightedEventRows.delete(row);
    }
    actionStackCandidates = null;
    hideActionStack();
  }

  function clearEventHighlightTimer() {
    if (eventHighlightTimer === null || eventHighlightTimer === undefined) return;
    const cancel = getClearTimeout();
    if (cancel) {
      try {
        cancel(eventHighlightTimer);
      } catch {
        // Ignore timer cancellation failures.
      }
    }
    eventHighlightTimer = null;
  }

  function refreshEventHighlight(video) {
    const candidates = getEventCandidates();
    if (candidates.length === 0) {
      clearEventHighlight();
      return -1;
    }
    const activeIndex = getActiveEventIndex(candidates, video);
    const activeCandidate = activeIndex >= 0 ? candidates[activeIndex] : null;
    const activeRow = getCandidateHighlightRow(activeCandidate);
    for (const row of Array.from(highlightedEventRows)) {
      if (row !== activeRow) {
        removeElementClass(row, EVENT_ROW_HIGHLIGHT_CLASS);
        highlightedEventRows.delete(row);
      }
    }
    if (activeRow) {
      addElementClass(activeRow, EVENT_ROW_HIGHLIGHT_CLASS);
      highlightedEventRows.add(activeRow);
    }
    updateActionStack(video, candidates, activeIndex);
    return activeIndex;
  }

  function refreshEventHighlightForActiveVideo() {
    let video = null;
    try {
      video = findActiveVideo();
    } catch {
      video = null;
    }
    return refreshEventHighlight(video);
  }

  function scheduleEventHighlightRefresh(video) {
    if (!enabled) return;
    if (eventHighlightTimer !== null && eventHighlightTimer !== undefined) return;
    const schedule = getSetTimeout();
    if (!schedule) {
      refreshEventHighlight(video);
      return;
    }
    eventHighlightTimer = schedule(() => {
      eventHighlightTimer = null;
      if (!enabled) return;
      refreshEventHighlight(video);
    }, 150);
  }

  function summarizeElement(element) {
    if (!element) return null;
    return {
      tag: element.tagName || "",
      id: element.id || "",
      className: typeof element.className === "string" ? element.className : "",
      title: element.title || (typeof element.getAttribute === "function" ? element.getAttribute("title") : "") || "",
      ariaLabel: typeof element.getAttribute === "function" ? element.getAttribute("aria-label") : null,
      text: typeof element.textContent === "string" ? element.textContent.trim().slice(0, 80) : "",
    };
  }

  function handleDebugRequest() {
    try {
      let version = EXTENSION_VERSION;
      try {
        const manifest = chrome.runtime.getManifest();
        if (manifest && manifest.version) version = manifest.version;
      } catch {
        version = EXTENSION_VERSION;
      }
      const payload = { version, debug: getEventNavigationDebug() };
      const root = document.documentElement || document.body;
      if (root && typeof root.setAttribute === "function") {
        root.setAttribute("data-cvc-debug", JSON.stringify(payload));
      }
    } catch (error) {
      const root = document.documentElement || document.body;
      if (root && typeof root.setAttribute === "function") {
        root.setAttribute("data-cvc-debug", JSON.stringify({ error: String((error && error.message) || error) }));
      }
    }
  }

  function getEventNavigationDebug() {
    let video = null;
    try {
      video = findActiveVideo();
    } catch {
      video = null;
    }
    const candidates = getEventCandidates();
    const activeIndex = getActiveEventIndex(candidates, video);
    const anchorIndex = findAnchorIndex(candidates);
    return {
      candidateCount: candidates.length,
      activeIndex,
      anchorIndex,
      videoTime: video && Number.isFinite(video.currentTime) ? video.currentTime : null,
      videoPaused: video ? Boolean(video.paused) : null,
      anchor: lastEventAnchor
        ? {
            rowIndex: lastEventAnchor.rowIndex,
            at: lastEventAnchor.at,
            timestamp: anchorIndex >= 0 ? candidates[anchorIndex].timestamp : null,
          }
        : null,
      activeElement: summarizeElement(document.activeElement),
      candidates: candidates.map((candidate, index) => ({
        index,
        element: summarizeElement(candidate.element),
        rowIndex:
          candidate.row && typeof candidate.row.getAttribute === "function"
            ? candidate.row.getAttribute("data-event-index")
            : null,
        timestamp: candidate.timestamp,
        displayTimestamp: candidate.displayTimestamp,
        editButton: summarizeElement(candidate.editButton),
        deleteButton: summarizeElement(candidate.deleteButton),
        active: isCandidateActive(candidate.element, candidate.panel) || isRowActive(candidate.row, candidate.panel),
      })),
      lastNavigation: lastEventNavigationDebug,
      lastEdit: lastEventEditDebug,
      lastDelete: lastEventDeleteDebug,
      lastFieldPositionAutoSave: lastFieldPositionAutoSaveDebug,
      loadMore: lastEventLoadMoreDebug,
      pendingLoadMore: pendingEventLoad
        ? { previousCount: pendingEventLoad.previousCount, attempts: pendingEventLoad.attempts }
        : null,
    };
  }

  function clickElement(element) {
    if (!element) return false;
    try {
      if (typeof element.click === "function") {
        element.click();
        return true;
      }
      if (typeof element.dispatchEvent === "function" && typeof MouseEvent === "function") {
        element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
        return true;
      }
    } catch {
      // Ignore click failures.
    }
    return false;
  }

  function clickSelectedEventControl(video, field, findButton) {
    const candidates = getEventCandidates();
    if (candidates.length === 0) {
      return { activeIndex: -1, candidateCount: 0, clicked: null };
    }
    const activeIndex = getActiveEventIndex(candidates, video);
    const candidate = activeIndex >= 0 ? candidates[activeIndex] : null;
    const button = candidate
      ? candidate[field] || findButton(candidate.element, candidate.row, candidate.panel)
      : null;
    if (!candidate || !button) {
      return { activeIndex, candidateCount: candidates.length, clicked: null };
    }
    setEventAnchor(candidate.element);
    clickElement(button);
    refreshEventHighlight(video);
    return { activeIndex, candidateCount: candidates.length, clicked: summarizeElement(button) };
  }

  function openEventEditor(video) {
    try {
      const result = clickSelectedEventControl(video, "editButton", findEditButtonForCandidate);
      lastEventEditDebug = { ...result, timestamp: Date.now() };
      return Boolean(result.clicked);
    } catch (error) {
      lastEventEditDebug = {
        error: String((error && error.message) || error),
        timestamp: Date.now(),
      };
      return false;
    }
  }

  function deleteSelectedEvent(video) {
    try {
      const result = clickSelectedEventControl(video, "deleteButton", findDeleteButtonForCandidate);
      lastEventDeleteDebug = { ...result, timestamp: Date.now() };
      return Boolean(result.clicked);
    } catch (error) {
      lastEventDeleteDebug = {
        error: String((error && error.message) || error),
        timestamp: Date.now(),
      };
      return false;
    }
  }

  function navigateEvent(video, direction) {
    try {
      const candidates = getEventCandidates();
      if (candidates.length === 0) return false;
      const activeIndex = getActiveEventIndex(candidates, video);
      const targetIndex = getEventNavigationTargetIndex(candidates, video, direction);
      const debugTargetIndex = targetIndex === null ? -1 : targetIndex;
      const currentTime = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const lastTimestamp = getLastEventTimestamp(candidates);
      const hasTimestamps = hasEventTimestamps(candidates);
      const needMore =
        hasTimestamps &&
        ((direction > 0 && targetIndex === null) ||
          (direction < 0 && lastTimestamp !== null && currentTime > lastTimestamp + EVENT_CURRENT_ROW_TOLERANCE));
      if (needMore) {
        if (pendingEventLoad) {
          pendingEventLoad.direction = direction;
          refreshEventHighlight(video);
          lastEventNavigationDebug = {
            direction,
            activeIndex,
            targetIndex: debugTargetIndex,
            candidateCount: candidates.length,
            clicked: null,
            loadingMore: true,
            timestamp: Date.now(),
          };
          return true;
        }
        if (startEventLoadMore(video, candidates, 0, direction)) {
          if (pendingEventLoad) {
            refreshEventHighlight(video);
            lastEventNavigationDebug = {
              direction,
              activeIndex,
              targetIndex: debugTargetIndex,
              candidateCount: candidates.length,
              clicked: null,
              loadingMore: true,
              timestamp: Date.now(),
            };
          }
          return true;
        }
      }
      if (pendingEventLoad) clearPendingEventLoad();
      let clickedElement = null;
      if (targetIndex !== null && targetIndex >= 0 && targetIndex < candidates.length) {
        clickedElement = candidates[targetIndex].element;
        setEventAnchor(clickedElement);
        clickElement(clickedElement);
        rememberEventTimestampForCandidate(candidates[targetIndex], video);
        refreshEventHighlight(video);
      }
      refreshEventHighlight(video);
      lastEventNavigationDebug = {
        direction,
        activeIndex,
        targetIndex: debugTargetIndex,
        candidateCount: candidates.length,
        clicked: summarizeElement(clickedElement),
        timestamp: Date.now(),
      };
      return true;
    } catch (error) {
      lastEventNavigationDebug = {
        direction,
        error: String((error && error.message) || error),
        timestamp: Date.now(),
      };
      return false;
    }
  }

  function suppressEvent(event) {
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") {
      event.stopImmediatePropagation();
    }
  }

  function handleKeyDown(event) {
    if (!enabled) return;
    if (event.isComposing || event.keyCode === 229 || event.which === 229) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const action = getAction(event);
    if (!action) return;
    const allowInteractive =
      action === "rewind" || action === "toggle" || action === "forward" || action === "pan";
    if (isEditableTarget(event, allowInteractive)) return;

    let video = null;
    try {
      video = findActiveVideo();
    } catch {
      video = null;
    }
    if (!video) return;

    const paused = isVideoPaused(video);
    const keyId = getKeyId(event);
    if ((action === "toggle" || action === "pan" || action === "edit" || action === "delete") && event.repeat) {
      if (keyId) handledKeys.add(keyId);
      suppressEvent(event);
      return;
    }

    try {
      if (action === "rewind") {
        if (paused) {
          stepFrames(video, -frameStepFrames);
        } else {
          seekVideo(video, -seekSeconds);
        }
      } else if (action === "forward") {
        if (paused) {
          stepFrames(video, frameStepFrames);
        } else {
          seekVideo(video, seekSeconds);
        }
      } else if (action === "stepBack") {
        if (!navigateEvent(video, -1)) {
          stepFrames(video, -frameStepFrames);
        }
      } else if (action === "stepForward") {
        if (!navigateEvent(video, 1)) {
          stepFrames(video, frameStepFrames);
        }
      } else if (action === "edit") {
        if (!openEventEditor(video)) return;
      } else if (action === "delete") {
        if (!deleteSelectedEvent(video)) return;
      } else if (action === "pan") {
        togglePanMode(video);
      } else {
        togglePlayback(video);
      }
    } catch {
      // Ignore players that throw while seeking or toggling.
    }

    if (keyId) handledKeys.add(keyId);
    suppressEvent(event);
  }

  function handleKeyUp(event) {
    if (!enabled) return;
    const keyId = getKeyId(event);
    if (!keyId || !handledKeys.has(keyId)) return;

    handledKeys.delete(keyId);
    suppressEvent(event);
  }

  function clearHandledKeys(event) {
    if (event && event.target && event.target !== window) return;
    handledKeys.clear();
  }

  globalThis.CustomVideoControlsApp = Object.freeze({
    getSeekSeconds: () => seekSeconds,
    setSeekSeconds,
    getFrameStepFrames: () => frameStepFrames,
    setFrameStepFrames,
    getPlaybackRate: () => playbackRate,
    setPlaybackRate,
    applyPlaybackRate,
    isEnabled: () => enabled,
    setEnabled,
    onSettingsChanged,
    seekBy,
    play: playVideo,
    pause: pauseVideo,
    toggle: togglePlayback,
    stepFrames,
    getFrameRate: getVideoFrameRate,
    getDocumentVideos,
    registerOverlayVideo,
    unregisterOverlayVideo,
    setPlaybackHint,
    markActiveVideo,
    getEventNavigationDebug,
    isPanMode,
    isVideoMoved,
    getPanOffset,
    getPanScale,
  });

  function init() {
    loadSettings();

    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
      try {
        chrome.storage.onChanged.addListener(handleStorageChange);
      } catch {
        // The extension context can be invalidated while a page is open.
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("cvc-debug-request", handleDebugRequest);
    window.addEventListener("blur", clearHandledKeys, true);
    window.addEventListener("pointermove", handlePointerMove, true);
    window.addEventListener("pointerup", handlePointerUp, true);
    window.addEventListener("pointercancel", handlePointerUp, true);
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("click", handleClick, true);
    document.addEventListener("dblclick", handleDoubleClick, true);

    for (const eventName of MEDIA_EVENTS) {
      document.addEventListener(eventName, rememberVideo, true);
    }

    refreshEventHighlightForActiveVideo();
  }

  init();
})();
