(function () {
  "use strict";

  const settings = globalThis.CustomVideoControls;
  const app = globalThis.CustomVideoControlsApp;
  if (!settings || !app) return;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const REPLACEMENT_MIN_WIDTH = 284;
  const ICON_PATHS = Object.freeze({
    undo: "M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z",
    skipBack: "M6 6h2v12H6zm3.5 6 8.5 6V6z",
    play: "M8 5v14l11-7z",
    pause: "M6 19h4V5H6v14zm8-14v14h4V5h-4z",
    skipForward: "M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z",
    redo: "M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z",
  });

  const HOST_STYLE = Object.freeze({
    position: "fixed",
    "z-index": "2147483647",
    "pointer-events": "none",
    display: "none",
    margin: "0",
    padding: "0",
    border: "0",
    "box-sizing": "border-box",
    overflow: "hidden",
    background: "transparent",
    "line-height": "normal",
    "font-size": "12px",
    direction: "ltr",
    "text-align": "left",
    color: "#ffffff",
    "font-family": "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, Helvetica, Arial, sans-serif",
    visibility: "visible",
    opacity: "1",
    transform: "none",
    filter: "none",
    "clip-path": "none",
    "max-width": "none",
    "max-height": "none",
    "min-width": "0",
    "min-height": "0",
    float: "none",
  });

  const OVERLAY_CSS = `
    .cvc-bar {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 5px;
      box-sizing: border-box;
      width: 100%;
      margin: 0;
      padding: 8px;
      border: 0;
      border-top: 1px solid rgba(255, 255, 255, 0.14);
      background: linear-gradient(to top, rgba(8, 10, 16, 0.96), rgba(8, 10, 16, 0.82) 65%, rgba(8, 10, 16, 0.45));
      box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.22);
      color: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 12px;
      font-weight: 500;
      line-height: 1.2;
      direction: ltr;
      text-align: left;
      pointer-events: auto;
      user-select: none;
      -webkit-user-select: none;
      -webkit-backdrop-filter: blur(6px);
      backdrop-filter: blur(6px);
      touch-action: manipulation;
    }

    .cvc-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      box-sizing: border-box;
      width: 30px;
      height: 30px;
      margin: 0;
      padding: 0;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
      font: inherit;
      line-height: 1;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease, transform 80ms ease, opacity 120ms ease;
      touch-action: manipulation;
      -webkit-appearance: none;
      appearance: none;
    }

    .cvc-btn:hover {
      background: rgba(255, 255, 255, 0.22);
      border-color: rgba(255, 255, 255, 0.3);
    }

    .cvc-btn:active {
      transform: scale(0.94);
    }

    .cvc-btn:focus-visible {
      outline: 2px solid #a5b4fc;
      outline-offset: 2px;
    }

    .cvc-btn:disabled {
      opacity: 0.35;
      cursor: default;
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.1);
      transform: none;
    }

    .cvc-btn svg {
      display: block;
      width: 17px;
      height: 17px;
      pointer-events: none;
    }

    .cvc-frame-step,
    .cvc-seek-interval,
    .cvc-playback-rate {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      box-sizing: border-box;
      height: 30px;
      margin: 0;
      padding: 0 8px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      cursor: pointer;
      color-scheme: dark;
      touch-action: manipulation;
    }

    .cvc-frame-step:hover,
    .cvc-seek-interval:hover,
    .cvc-playback-rate:hover {
      background: rgba(255, 255, 255, 0.22);
      border-color: rgba(255, 255, 255, 0.3);
    }

    .cvc-frame-step:focus-visible,
    .cvc-seek-interval:focus-visible,
    .cvc-playback-rate:focus-visible {
      outline: 2px solid #a5b4fc;
      outline-offset: 2px;
    }

    .cvc-frame-step option,
    .cvc-seek-interval option,
    .cvc-playback-rate option {
      background: #111827;
      color: #ffffff;
    }

    .cvc-bar.is-replacement {
      top: 0;
      bottom: 0;
      align-items: center;
      flex-wrap: nowrap;
      gap: 4px;
      padding: 0;
      border-top: 0;
      background: transparent;
      box-shadow: none;
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }

    .cvc-bar.is-replacement .cvc-btn {
      width: 26px;
      height: 26px;
      border-color: transparent;
      background: transparent;
      box-shadow: none;
    }

    .cvc-bar.is-replacement .cvc-btn:hover {
      background: rgba(255, 255, 255, 0.14);
      border-color: transparent;
    }

    .cvc-bar.is-replacement .cvc-btn:active {
      background: rgba(255, 255, 255, 0.22);
    }

    .cvc-bar.is-replacement .cvc-btn svg {
      width: 16px;
      height: 16px;
      filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
    }

    .cvc-bar.is-replacement .cvc-frame-step,
    .cvc-bar.is-replacement .cvc-seek-interval,
    .cvc-bar.is-replacement .cvc-playback-rate {
      width: 76px;
      height: 26px;
      padding: 0 4px;
      border-color: transparent;
      background: transparent;
      font-size: 11px;
      filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
    }

    .cvc-bar.is-replacement .cvc-seek-interval,
    .cvc-bar.is-replacement .cvc-playback-rate {
      width: 54px;
    }

    .cvc-bar.is-replacement .cvc-frame-step:hover,
    .cvc-bar.is-replacement .cvc-seek-interval:hover,
    .cvc-bar.is-replacement .cvc-playback-rate:hover {
      background: rgba(255, 255, 255, 0.14);
      border-color: transparent;
    }

    @media (prefers-reduced-motion: reduce) {
      .cvc-btn {
        transition: none;
      }
    }
  `;

  function formatSeconds(seconds) {
    return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  }

  function formatFrames(frames) {
    return `${frames} ${frames === 1 ? "frame" : "frames"}`;
  }

  function formatRate(rate) {
    return `${rate}x`;
  }

  function getUnpannedRect(video, rect) {
    if (!rect) return rect;
    if (typeof app.isVideoMoved !== "function" || !app.isVideoMoved(video)) return rect;
    const offset = typeof app.getPanOffset === "function" ? app.getPanOffset(video) : null;
    const scale = typeof app.getPanScale === "function" ? app.getPanScale(video) : null;
    if (!offset || !scale) return rect;
    const dx = offset.x * scale.x;
    const dy = offset.y * scale.y;
    return {
      left: rect.left - dx,
      top: rect.top - dy,
      right: rect.right - dx,
      bottom: rect.bottom - dy,
      width: rect.width,
      height: rect.height,
    };
  }

  function createIcon(name) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", ICON_PATHS[name]);
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
    return svg;
  }

  function createButton(label, iconName) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "cvc-btn";
    button.setAttribute("aria-label", label);
    button.title = label;
    const icon = createIcon(iconName);
    button.appendChild(icon);
    button._iconPath = icon.children[0] || null;
    return button;
  }

  function createFrameSelect() {
    const select = document.createElement("select");
    select.className = "cvc-frame-step";
    select.setAttribute("aria-label", "Frame step");
    select.title = "Frame step";
    const options = settings.FRAME_STEP_OPTIONS || [1, 5, 10, 15, 30];
    for (const frames of options) {
      const option = document.createElement("option");
      option.value = String(frames);
      option.textContent = formatFrames(frames);
      select.appendChild(option);
    }
    return select;
  }

  function createSeekSelect() {
    const select = document.createElement("select");
    select.className = "cvc-seek-interval";
    select.setAttribute("aria-label", "Seek interval");
    select.title = "Seek interval";
    const options = settings.SEEK_OPTIONS || [1, 3, 5, 10];
    for (const seconds of options) {
      const option = document.createElement("option");
      option.value = String(seconds);
      option.textContent = `${seconds}s`;
      select.appendChild(option);
    }
    return select;
  }

  function createSpeedSelect() {
    const select = document.createElement("select");
    select.className = "cvc-playback-rate";
    select.setAttribute("aria-label", "Playback speed");
    select.title = "Playback speed";
    const options = settings.PLAYBACK_RATE_OPTIONS || [1, 1.1, 1.15, 1.2, 1.25];
    for (const rate of options) {
      const option = document.createElement("option");
      option.value = String(rate);
      option.textContent = formatRate(rate);
      select.appendChild(option);
    }
    return select;
  }

  function setButtonIcon(button, iconName) {
    if (button && button._iconPath && ICON_PATHS[iconName]) {
      button._iconPath.setAttribute("d", ICON_PATHS[iconName]);
    }
  }

  function isInside(node, ancestor) {
    let current = node;
    const seen = new Set();

    while (current && !seen.has(current)) {
      seen.add(current);
      if (current === ancestor) return true;
      if (current.parentNode) {
        current = current.parentNode;
        continue;
      }
      if (current.host) {
        current = current.host;
        continue;
      }
      break;
    }

    return false;
  }

  const shadowRootCache = new WeakMap();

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

  function getVisibleRect(element) {
    if (!element || !element.isConnected) return null;
    const rect = element.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;

    const view = element.ownerDocument && element.ownerDocument.defaultView;
    if (view && typeof view.getComputedStyle === "function") {
      try {
        const style = view.getComputedStyle(element);
        if (style && (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse")) {
          return null;
        }
      } catch {
        // Ignore computed style failures.
      }
    }

    return rect;
  }

  function findCanvasFallbackRect(video) {
    let ancestor = video.parentElement || (video.parentNode && video.parentNode.nodeType === 11 ? video.parentNode : null);

    for (let depth = 0; ancestor && depth < 4; depth += 1) {
      if (ancestor === document.body || ancestor === document.documentElement) break;

      if (typeof ancestor.querySelectorAll === "function") {
        for (const canvas of ancestor.querySelectorAll("canvas")) {
          const rect = getVisibleRect(canvas);
          if (rect && rect.width >= 80 && rect.height >= 60) return rect;
        }
      }

      if (ancestor.nodeType === 11) {
        ancestor = ancestor.host || null;
      } else {
        ancestor = ancestor.parentElement || null;
      }
    }

    return null;
  }

  const CONTROL_PATTERN = /(play|pause|skip|rewind|forward|back|next|previous|undo|redo|replay|step)/i;
  const CONTROL_CLASS_PATTERN =
    /(^|[-_\s])(play|pause|skip|rewind|forward|back|next|previous|undo|redo|replay|step)([-_\s]|$)/i;
  const EVENT_PANEL_PATTERN =
    /\b(events?|chapters?|timeline|markers?|transcript|playlist|segments?|highlights?|bookmarks?|cues?)\b|(?:events?|chapters?|markers?|timestamps?|highlights?|segments?|bookmarks?|transcript|timeline|playlist)(?:Panel|List|Container|Section|Item|Button|Play|Card|Row|Wrapper)/i;
  const EVENT_BUTTON_PATTERN =
    /\b(events?|chapters?|markers?|timestamps?|highlights?|segments?|cues?|bookmarks?|transcript|timeline|playlist)\b|(?:events?|chapters?|markers?|timestamps?|highlights?|segments?|bookmarks?|transcript|timeline|playlist)(?:Panel|List|Container|Section|Item|Button|Play|Card|Row|Wrapper)/i;

  function isEventPanelControl(element) {
    if (!element) return false;
    const ownParts = [];
    const addOwn = (value) => {
      if (typeof value === "string" && value.trim()) ownParts.push(value.trim());
    };
    if (typeof element.className === "string") addOwn(element.className);
    addOwn(element.id);
    if (typeof element.getAttribute === "function") {
      for (const attribute of [
        "aria-label",
        "aria-description",
        "title",
        "data-testid",
        "data-test",
        "data-action",
        "data-name",
        "data-role",
        "name",
      ]) {
        const value = element.getAttribute(attribute);
        if (value) addOwn(value);
      }
    }
    if (element.title) addOwn(element.title);
    if (element.textContent) addOwn(element.textContent);
    if (EVENT_BUTTON_PATTERN.test(ownParts.join(" ").toLowerCase())) return true;

    let node = element.parentElement;
    for (let depth = 0; node && depth < 4; depth += 1) {
      if (node === document.body || node === document.documentElement) break;
      const parts = [];
      const addNode = (value) => {
        if (typeof value === "string" && value.trim()) parts.push(value.trim());
      };
      if (typeof node.className === "string") addNode(node.className);
      addNode(node.id);
      if (typeof node.getAttribute === "function") {
        for (const attribute of ["aria-label", "title", "data-testid", "data-test", "data-role", "role"]) {
          const value = node.getAttribute(attribute);
          if (value) addNode(value);
        }
      }
      if (node.role) addNode(node.role);
      if (EVENT_PANEL_PATTERN.test(parts.join(" ").toLowerCase())) return true;
      node = node.parentElement;
    }
    return false;
  }

  function isControlCandidate(element) {
    if (!element) return false;
    if (isEventPanelControl(element)) return false;
    const labelParts = [];
    if (typeof element.getAttribute === "function") {
      for (const attribute of [
        "aria-label",
        "aria-description",
        "title",
        "data-testid",
        "data-test",
        "data-action",
        "data-icon",
        "data-name",
        "data-role",
        "name",
      ]) {
        const value = element.getAttribute(attribute);
        if (value) labelParts.push(value);
      }
    }
    if (element.title) labelParts.push(element.title);
    if (element.textContent) labelParts.push(element.textContent);
    const label = labelParts.join(" ").trim().toLowerCase();
    if (label && CONTROL_PATTERN.test(label)) return true;

    const className = typeof element.className === "string" ? element.className : "";
    const id = element.id || "";
    return CONTROL_CLASS_PATTERN.test(`${className} ${id}`.toLowerCase());
  }

  function getControlText(element) {
    if (!element) return "";
    const parts = [];
    if (typeof element.getAttribute === "function") {
      for (const attribute of [
        "aria-label",
        "aria-description",
        "title",
        "data-testid",
        "data-test",
        "data-action",
        "data-icon",
        "data-name",
        "data-role",
        "name",
      ]) {
        const value = element.getAttribute(attribute);
        if (value) parts.push(value);
      }
    }
    if (element.title) parts.push(element.title);
    if (element.textContent) parts.push(element.textContent);
    const className = typeof element.className === "string" ? element.className : "";
    const id = element.id || "";
    return `${parts.join(" ")} ${className} ${id}`.trim().toLowerCase();
  }

  function getPlaybackHint(elements) {
    for (const element of elements) {
      const text = getControlText(element);
      const hasPlay = /(^|[^a-z])play([^a-z]|$)/.test(text);
      const hasPause = /(^|[^a-z])pause([^a-z]|$)/.test(text);
      if (hasPause && !hasPlay) return false;
      if (hasPlay && !hasPause) return true;
    }
    return null;
  }

  function isNearVideo(rect, videoRect) {
    if (!rect || !videoRect) return false;
    const horizontalOverlap = rect.right > videoRect.left && rect.left < videoRect.right;
    const verticalNear = rect.bottom > videoRect.top - 80 && rect.top < videoRect.bottom + 300;
    return horizontalOverlap && verticalNear;
  }

  function getUnionRect(elements) {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;

    for (const element of elements) {
      if (!element || typeof element.getBoundingClientRect !== "function") continue;
      const rect = element.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) continue;
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
    }

    if (!Number.isFinite(left) || !Number.isFinite(top) || right <= left || bottom <= top) return null;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function detectOriginalControls(video, videoRect) {
    if (!video || !videoRect) return null;
    const ownerDocument = video.ownerDocument || document;
    const candidates = [];
    const seen = new Set();

    const addCandidates = (root) => {
      if (!root || typeof root.querySelectorAll !== "function") return;
      for (const selector of ["button", '[role="button"]']) {
        let elements;
        try {
          elements = root.querySelectorAll(selector);
        } catch {
          continue;
        }
        for (const element of elements) {
          if (seen.has(element)) continue;
          seen.add(element);
          if (!isControlCandidate(element)) continue;
          const rect = getVisibleRect(element);
          if (!rect || !isNearVideo(rect, videoRect)) continue;
          candidates.push({ element, rect });
        }
      }
    };

    let ancestor =
      video.parentElement || (video.parentNode && video.parentNode.nodeType === 11 ? video.parentNode : null);
    for (let depth = 0; ancestor && depth < 6; depth += 1) {
      if (ancestor === ownerDocument.documentElement) break;
      if (ancestor === ownerDocument.body && depth > 0) break;
      if (typeof ancestor.querySelectorAll === "function") {
        let ancestorVideos = [];
        try {
          ancestorVideos = ancestor.querySelectorAll("video");
        } catch {
          ancestorVideos = [];
        }
        if (ancestorVideos.length > 1) break;
      }
      addCandidates(ancestor);
      if (ancestor.nodeType === 11) {
        ancestor = ancestor.host || null;
      } else {
        ancestor = ancestor.parentElement || null;
      }
    }

    if (candidates.length < 3) return null;

    const clusters = [];
    for (const candidate of candidates) {
      const centerY = candidate.rect.top + candidate.rect.height / 2;
      let cluster = null;
      for (const existing of clusters) {
        if (Math.abs(existing.centerY - centerY) <= 24) {
          cluster = existing;
          break;
        }
      }
      if (!cluster) {
        cluster = { centerY, items: [] };
        clusters.push(cluster);
      }
      cluster.items.push(candidate);
      cluster.centerY =
        cluster.items.reduce((sum, item) => sum + item.rect.top + item.rect.height / 2, 0) / cluster.items.length;
    }

    clusters.sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return Math.abs(a.centerY - videoRect.bottom) - Math.abs(b.centerY - videoRect.bottom);
    });

    const best = clusters[0];
    if (!best || best.items.length < 3) return null;

    const elements = best.items.map((item) => item.element);
    const rect = getUnionRect(elements);
    if (!rect) return null;
    return { elements, rect };
  }

  function hideOriginalControl(element) {
    const entry = {
      element,
      visibility: element.style.getPropertyValue("visibility"),
      pointerEvents: element.style.getPropertyValue("pointer-events"),
    };
    element.style.setProperty("visibility", "hidden", "important");
    element.style.setProperty("pointer-events", "none", "important");
    return entry;
  }

  function restoreHiddenControl(entry) {
    if (!entry || !entry.element || !entry.element.style) return;
    try {
      if (entry.visibility) entry.element.style.setProperty("visibility", entry.visibility);
      else entry.element.style.removeProperty("visibility");
      if (entry.pointerEvents) entry.element.style.setProperty("pointer-events", entry.pointerEvents);
      else entry.element.style.removeProperty("pointer-events");
    } catch {
      // Ignore style restoration failures.
    }
  }

  function isTopLayerElement(element) {
    if (!element || element.nodeType !== 1) return false;
    try {
      if (typeof element.matches === "function") {
        if (element.matches(":modal")) return true;
        if (element.matches(":popover-open")) return true;
      }
    } catch {
      // Ignore unsupported pseudo-classes.
    }
    return element.tagName === "DIALOG" && element.open === true;
  }

  function findTopLayerAncestor(video) {
    let current = video.parentNode;
    const seen = new Set();

    while (current && !seen.has(current)) {
      seen.add(current);
      if (isTopLayerElement(current)) return current;
      if (current.parentNode) {
        current = current.parentNode;
        continue;
      }
      if (current.host) {
        current = current.host;
        continue;
      }
      break;
    }

    return null;
  }

  function start() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", start, { once: true });
      return;
    }
    initOverlayManager();
  }

  function initOverlayManager() {
    const overlays = new Map();
    const observedRoots = new WeakSet();
    let observer = null;
    let syncScheduled = false;

    function scheduleSync() {
      if (!app.isEnabled() || syncScheduled) return;
      syncScheduled = true;
      setTimeout(() => {
        syncScheduled = false;
        syncOverlays();
      }, 50);
    }

    function observeRoot(root) {
      if (!observer || !root || observedRoots.has(root)) return;
      observedRoots.add(root);
      try {
        observer.observe(root, { childList: true, subtree: true });
      } catch {
        // Ignore roots that cannot be observed.
      }
    }

    function observeShadowRoots() {
      if (!observer) return;

      const visit = (root) => {
        if (!root || typeof root.querySelectorAll !== "function") return;
        for (const element of root.querySelectorAll("*")) {
          const shadowRoot = getShadowRoot(element);
          if (shadowRoot) {
            observeRoot(shadowRoot);
            visit(shadowRoot);
          }
        }
      };

      visit(document);
    }

    function syncOverlays() {
      if (!app.isEnabled()) {
        for (const controller of Array.from(overlays.values())) {
          controller.destroy();
        }
        overlays.clear();
        return;
      }

      const videos = app.getDocumentVideos();
      const current = new Set(videos);

      for (const [video, controller] of Array.from(overlays.entries())) {
        if (!current.has(video) || !video.isConnected) {
          controller.destroy();
          overlays.delete(video);
        }
      }

      for (const video of videos) {
        if (!overlays.has(video)) {
          const controller = createOverlayController(video);
          if (controller) overlays.set(video, controller);
        }
      }

      for (const controller of overlays.values()) {
        controller.refresh();
      }

      observeShadowRoots();
    }

    function createOverlayController(video) {
      if (!document.body) return null;

      const host = document.createElement("cvc-overlay");
      host.setAttribute("data-cvc-overlay", "");
      host.setAttribute("data-cvc-version", "1.0.43");
      for (const [property, value] of Object.entries(HOST_STYLE)) {
        host.style.setProperty(property, value, "important");
      }

      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = OVERLAY_CSS;
      shadow.appendChild(style);

      const bar = document.createElement("div");
      bar.className = "cvc-bar";
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", "Custom video controls");

      const undoButton = createButton("Rewind", "undo");
      const skipBackButton = createButton("Step back", "skipBack");
      const playPauseButton = createButton("Play", "play");
      const skipForwardButton = createButton("Step forward", "skipForward");
      const redoButton = createButton("Forward", "redo");
      const frameSelect = createFrameSelect();
      const seekSelect = createSeekSelect();
      const speedSelect = createSpeedSelect();

      for (const child of [
        undoButton,
        skipBackButton,
        playPauseButton,
        skipForwardButton,
        redoButton,
        frameSelect,
        seekSelect,
        speedSelect,
      ]) {
        bar.appendChild(child);
      }
      shadow.appendChild(bar);

      let destroyed = false;
      let positionScheduled = false;
      let resizeObserver = null;
      const videoListeners = [];
      let hiddenControls = [];
      let replacementElements = [];
      let originalControls = false;
      try {
        originalControls = Boolean(video.controls);
      } catch {
        originalControls = false;
      }

      function destroy() {
        if (destroyed) return;
        destroyed = true;
        window.removeEventListener("scroll", schedulePositionUpdate, true);
        window.removeEventListener("resize", schedulePositionUpdate);
        for (const [type, listener] of videoListeners) {
          video.removeEventListener(type, listener);
        }
        if (resizeObserver) resizeObserver.disconnect();
        restoreHiddenControls();
        if (typeof app.unregisterOverlayVideo === "function") {
          app.unregisterOverlayVideo(video);
        }
        if (typeof app.setPlaybackHint === "function") {
          app.setPlaybackHint(video, null);
        }
        if (host.parentNode) host.parentNode.removeChild(host);
        try {
          if (video.controls !== originalControls) video.controls = originalControls;
        } catch {
          // Ignore players that reject controls changes.
        }
        if (video.classList && video.classList.contains("cvc-controlled")) {
          video.classList.remove("cvc-controlled");
        }
        overlays.delete(video);
      }

      function hideNativeControls() {
        if (destroyed) return;

        if (document.fullscreenElement === video) {
          try {
            if (!video.controls) video.controls = true;
          } catch {
            // Ignore players that reject controls changes.
          }
          if (video.classList && video.classList.contains("cvc-controlled")) {
            video.classList.remove("cvc-controlled");
          }
          return;
        }

        try {
          if (video.controls) video.controls = false;
        } catch {
          // Ignore players that reject controls changes.
        }
        if (video.classList && !video.classList.contains("cvc-controlled")) {
          video.classList.add("cvc-controlled");
        }
      }

      function syncTopLayerHost() {
        if (destroyed) return;
        let parent = document.body;
        const fullscreenElement = document.fullscreenElement;
        let topLayerElement = null;

        if (fullscreenElement && fullscreenElement !== video && isInside(video, fullscreenElement)) {
          topLayerElement = fullscreenElement;
        } else {
          topLayerElement = findTopLayerAncestor(video);
        }

        if (topLayerElement && topLayerElement !== video) {
          const topLayerShadowRoot = getShadowRoot(topLayerElement);
          if (topLayerShadowRoot && isInside(video, topLayerShadowRoot)) {
            parent = topLayerShadowRoot;
          } else {
            parent = topLayerElement;
          }
        }

        if (parent && host.parentNode !== parent) {
          parent.appendChild(host);
        }
      }

      function restoreHiddenControls() {
        for (const entry of hiddenControls) {
          restoreHiddenControl(entry);
        }
        hiddenControls = [];
        replacementElements = [];
      }

      function syncReplacementControls() {
        if (destroyed) return;
        restoreHiddenControls();
        const currentVideoRect = getVisibleRect(video) || findCanvasFallbackRect(video);
        const videoRect = getUnpannedRect(video, currentVideoRect);
        if (!videoRect) {
          if (typeof app.setPlaybackHint === "function") app.setPlaybackHint(video, null);
          bar.classList.remove("is-replacement");
          return;
        }

        const detected = detectOriginalControls(video, videoRect);
        if (!detected) {
          if (typeof app.setPlaybackHint === "function") app.setPlaybackHint(video, null);
          bar.classList.remove("is-replacement");
          return;
        }

        replacementElements = detected.elements;
        for (const element of replacementElements) {
          hiddenControls.push(hideOriginalControl(element));
        }
        if (typeof app.setPlaybackHint === "function") {
          app.setPlaybackHint(video, getPlaybackHint(replacementElements));
        }
        bar.classList.add("is-replacement");
      }

      function updatePosition() {
        if (destroyed) return;
        if (!video.isConnected) {
          destroy();
          return;
        }

        let rect = null;
        let computed = null;
        let replacement = false;

        if (replacementElements.length > 0) {
          rect = getUnionRect(replacementElements);
          if (rect) {
            replacement = true;
          } else {
            restoreHiddenControls();
            bar.classList.remove("is-replacement");
          }
        }

        if (!rect) {
          rect = getUnpannedRect(video, video.getBoundingClientRect());
          const view = video.ownerDocument && video.ownerDocument.defaultView;
          if (view && typeof view.getComputedStyle === "function") {
            try {
              computed = view.getComputedStyle(video);
            } catch {
              computed = null;
            }
          }

          const videoHidden =
            !rect ||
            rect.width <= 0 ||
            rect.height <= 0 ||
            (computed &&
              (computed.display === "none" || computed.visibility === "hidden" || computed.visibility === "collapse"));

          if (videoHidden) {
            const fallbackRect = findCanvasFallbackRect(video);
            if (!fallbackRect) {
              host.style.setProperty("display", "none", "important");
              return;
            }
            rect = fallbackRect;
            computed = null;
          }
        }

        if (replacement) {
          const width = Math.max(rect.width, REPLACEMENT_MIN_WIDTH);
          const height = Math.max(rect.height, 36);
          const left = rect.left + (rect.width - width) / 2;
          const top = rect.top + (rect.height - height) / 2;
          rect = { left, top, width, height, right: left + width, bottom: top + height };
        }

        host.style.setProperty("display", "block", "important");
        host.style.setProperty("left", `${rect.left}px`, "important");
        host.style.setProperty("top", `${rect.top}px`, "important");
        host.style.setProperty("width", `${rect.width}px`, "important");
        host.style.setProperty("height", `${rect.height}px`, "important");

        if (replacement) {
          host.style.setProperty("border-radius", "0", "important");
        } else if (computed) {
          const bottomLeft = computed.borderBottomLeftRadius || "0px";
          const bottomRight = computed.borderBottomRightRadius || "0px";
          host.style.setProperty("border-radius", `0 0 ${bottomLeft} ${bottomRight}`, "important");
        }
      }

      function schedulePositionUpdate() {
        if (destroyed || positionScheduled) return;
        positionScheduled = true;
        const run = () => {
          positionScheduled = false;
          updatePosition();
        };
        if (typeof window.requestAnimationFrame === "function") {
          window.requestAnimationFrame(run);
        } else {
          setTimeout(run, 16);
        }
      }

      function syncState() {
        if (destroyed) return;

        const playing = !video.paused && !video.ended;
        const seek = app.getSeekSeconds();
        const frames = app.getFrameStepFrames();
        const rate = typeof app.getPlaybackRate === "function" ? app.getPlaybackRate() : 1;

        frameSelect.value = String(frames);
        frameSelect.title = `Frame step: ${formatFrames(frames)}`;
        seekSelect.value = String(seek);
        seekSelect.title = `Seek interval: ${formatSeconds(seek)}`;
        speedSelect.value = String(rate);
        speedSelect.title = `Playback speed: ${formatRate(rate)}`;

        const playPauseLabel = playing ? "Pause" : "Play";
        playPauseButton.setAttribute("aria-label", playPauseLabel);
        playPauseButton.title = playPauseLabel;
        setButtonIcon(playPauseButton, playing ? "pause" : "play");

        const undoLabel = `Rewind ${formatSeconds(seek)}`;
        const redoLabel = `Forward ${formatSeconds(seek)}`;
        undoButton.setAttribute("aria-label", undoLabel);
        undoButton.title = undoLabel;
        redoButton.setAttribute("aria-label", redoLabel);
        redoButton.title = redoLabel;

        const skipBackLabel = `Step back ${formatFrames(frames)}`;
        const skipForwardLabel = `Step forward ${formatFrames(frames)}`;
        skipBackButton.setAttribute("aria-label", skipBackLabel);
        skipBackButton.title = skipBackLabel;
        skipForwardButton.setAttribute("aria-label", skipForwardLabel);
        skipForwardButton.title = skipForwardLabel;
      }

      function refresh() {
        if (destroyed) return;
        hideNativeControls();
        syncTopLayerHost();
        syncReplacementControls();
        syncState();
        schedulePositionUpdate();
      }

      function stop(event) {
        event.preventDefault();
        event.stopPropagation();
      }

      undoButton.addEventListener("click", (event) => {
        stop(event);
        app.seekBy(video, -app.getSeekSeconds());
        syncState();
      });

      skipBackButton.addEventListener("click", (event) => {
        stop(event);
        app.stepFrames(video, -app.getFrameStepFrames());
        syncState();
      });

      playPauseButton.addEventListener("click", (event) => {
        stop(event);
        app.toggle(video);
        syncState();
      });

      skipForwardButton.addEventListener("click", (event) => {
        stop(event);
        app.stepFrames(video, app.getFrameStepFrames());
        syncState();
      });

      redoButton.addEventListener("click", (event) => {
        stop(event);
        app.seekBy(video, app.getSeekSeconds());
        syncState();
      });

      frameSelect.addEventListener("change", (event) => {
        event.stopPropagation();
        const next = app.setFrameStepFrames(frameSelect.value);
        frameSelect.value = String(next);
        if (typeof frameSelect.blur === "function") frameSelect.blur();
        syncState();
      });

      seekSelect.addEventListener("change", (event) => {
        event.stopPropagation();
        if (typeof app.setSeekSeconds === "function") {
          const next = app.setSeekSeconds(seekSelect.value);
          seekSelect.value = String(next);
        }
        if (typeof seekSelect.blur === "function") seekSelect.blur();
        syncState();
      });

      speedSelect.addEventListener("change", (event) => {
        event.stopPropagation();
        if (typeof app.setPlaybackRate === "function") {
          const next = app.setPlaybackRate(speedSelect.value, video);
          speedSelect.value = String(next);
        }
        if (typeof speedSelect.blur === "function") speedSelect.blur();
        syncState();
      });

      for (const type of [
        "pointerdown",
        "pointerup",
        "mousedown",
        "mouseup",
        "touchstart",
        "touchend",
        "click",
        "dblclick",
        "keydown",
        "keyup",
      ]) {
        bar.addEventListener(type, (event) => event.stopPropagation());
      }

      const markActive = () => {
        if (typeof app.markActiveVideo === "function") app.markActiveVideo(video);
      };
      bar.addEventListener("pointerdown", markActive, true);
      bar.addEventListener("click", markActive, true);

      function addVideoListener(type, listener) {
        video.addEventListener(type, listener);
        videoListeners.push([type, listener]);
      }

      const onVideoState = () => {
        hideNativeControls();
        syncState();
        schedulePositionUpdate();
      };
      for (const type of ["play", "pause", "ended", "loadedmetadata", "emptied", "resize", "ratechange"]) {
        addVideoListener(type, onVideoState);
      }

      const onVideoPointer = () => {
        hideNativeControls();
        schedulePositionUpdate();
      };
      for (const type of ["pointerover", "focusin"]) {
        addVideoListener(type, onVideoPointer);
      }

      window.addEventListener("scroll", schedulePositionUpdate, true);
      window.addEventListener("resize", schedulePositionUpdate);

      if (typeof ResizeObserver === "function") {
        resizeObserver = new ResizeObserver(schedulePositionUpdate);
        resizeObserver.observe(video);
      }

      hideNativeControls();
      syncTopLayerHost();
      syncReplacementControls();
      updatePosition();
      if (
        typeof app.applyPlaybackRate === "function" &&
        typeof app.getPlaybackRate === "function" &&
        app.getPlaybackRate() !== 1
      ) {
        app.applyPlaybackRate(video);
      }
      syncState();
      if (typeof app.registerOverlayVideo === "function") {
        app.registerOverlayVideo(video);
      }

      return {
        refresh,
        syncState,
        destroy,
        reposition: schedulePositionUpdate,
        applyPlaybackRate: () => {
          if (typeof app.applyPlaybackRate === "function") app.applyPlaybackRate(video);
        },
      };
    }

    app.onSettingsChanged(() => {
      if (!app.isEnabled()) {
        for (const controller of Array.from(overlays.values())) {
          controller.destroy();
        }
        overlays.clear();
        return;
      }

      for (const controller of overlays.values()) {
        if (typeof controller.applyPlaybackRate === "function") controller.applyPlaybackRate();
        controller.syncState();
      }
      scheduleSync();
    });

    if (typeof MutationObserver === "function") {
      observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
          if (nodes.length > 0 && nodes.every((node) => node.nodeType === 1 && node.tagName === "CVC-OVERLAY")) {
            continue;
          }
          scheduleSync();
          return;
        }
      });
      const root = document.documentElement || document.body;
      if (root) observeRoot(root);
    }

    for (const eventName of [
      "play",
      "playing",
      "loadedmetadata",
      "pointerover",
      "focusin",
      "click",
      "pointerdown",
      "toggle",
      "close",
    ]) {
      document.addEventListener(eventName, scheduleSync, true);
    }

    window.addEventListener("load", scheduleSync, { once: true });
    setTimeout(scheduleSync, 1000);
    setTimeout(scheduleSync, 3000);

    document.addEventListener("fullscreenchange", () => {
      for (const controller of overlays.values()) {
        controller.refresh();
      }
    });

    document.addEventListener(
      "cvc-video-transform",
      () => {
        for (const controller of overlays.values()) {
          if (typeof controller.reposition === "function") controller.reposition();
        }
      },
      true
    );

    document.addEventListener(
      "cvc-pan-mode-change",
      () => {
        for (const controller of overlays.values()) {
          controller.refresh();
        }
      },
      true
    );

    syncOverlays();
  }

  start();
})();
