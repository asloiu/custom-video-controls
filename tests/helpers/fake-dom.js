"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..", "..");
const settingsSource = fs.readFileSync(path.join(projectRoot, "settings.js"), "utf8");
const contentSource = fs.readFileSync(path.join(projectRoot, "content.js"), "utf8");
const popupSource = fs.readFileSync(path.join(projectRoot, "popup.js"), "utf8");

class FakeEvent {
  constructor(type, props = {}) {
    this.type = type;
    this.defaultPrevented = false;
    this.propagationStopped = false;
    this.immediatePropagationStopped = false;
    this.target = null;
    this.currentTarget = null;
    this.ctrlKey = false;
    this.metaKey = false;
    this.altKey = false;
    this.shiftKey = false;
    this.repeat = false;
    this.isComposing = false;
    this.keyCode = 0;
    this.which = 0;
    this.code = "";
    this.key = "";
    this._path = null;
    Object.assign(this, props);
  }

  preventDefault() {
    this.defaultPrevented = true;
  }

  stopPropagation() {
    this.propagationStopped = true;
  }

  stopImmediatePropagation() {
    this.immediatePropagationStopped = true;
    this.propagationStopped = true;
  }

  composedPath() {
    return this._path || (this.target ? [this.target] : []);
  }
}

class FakeEventTarget {
  constructor() {
    this.listeners = new Map();
  }

  addEventListener(type, listener, options) {
    const capture = typeof options === "boolean" ? options : Boolean(options && options.capture);
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ listener, capture });
  }

  removeEventListener(type, listener, options) {
    const capture = typeof options === "boolean" ? options : Boolean(options && options.capture);
    const entries = this.listeners.get(type);
    if (!entries) return;
    const index = entries.findIndex((entry) => entry.listener === listener && entry.capture === capture);
    if (index >= 0) entries.splice(index, 1);
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this;
    event.currentTarget = this;
    const entries = (this.listeners.get(event.type) || []).slice();
    for (const entry of entries) {
      if (event.immediatePropagationStopped) break;
      entry.listener.call(this, event);
    }
    return !event.defaultPrevented;
  }
}

function matchesSelector(element, selector) {
  if (selector === "*") return true;
  if (selector === "video") return element.tagName === "VIDEO";
  if (selector === "canvas") return element.tagName === "CANVAS";
  if (selector === "iframe") return element.tagName === "IFRAME";
  if (selector === '[role="textbox"]') return element.role === "textbox";
  return false;
}

class FakeStyle {
  constructor() {
    this.properties = new Map();
  }

  setProperty(name, value, priority) {
    this.properties.set(name, { value: String(value), priority: priority || "" });
  }

  getPropertyValue(name) {
    const entry = this.properties.get(name);
    return entry ? entry.value : "";
  }

  getPropertyPriority(name) {
    const entry = this.properties.get(name);
    return entry ? entry.priority : "";
  }

  removeProperty(name) {
    this.properties.delete(name);
  }
}

class FakeElement {
  constructor(tagName, ownerDocument, props = {}) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentElement = null;
    this.isConnected = false;
    this.isContentEditable = false;
    this.shadowRoot = null;
    this.closedShadowRoot = null;
    this.contentDocument = null;
    this.computedStyle = { display: "block", visibility: "visible" };
    this.rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
    this.role = null;
    this.id = "";
    this.className = "";
    this.attributes = new Map();
    this.style = new FakeStyle();
    Object.assign(this, props);
  }

  setAttribute(name, value) {
    const key = String(name);
    const text = String(value);
    this.attributes.set(key, text);
    if (key === "class") this.className = text;
    if (key === "id") this.id = text;
    if (key === "role") this.role = text;
  }

  getAttribute(name) {
    const key = String(name);
    return this.attributes.has(key) ? this.attributes.get(key) : null;
  }

  appendChild(child) {
    child.parentElement = this;
    child.setOwnerDocument(this.ownerDocument);
    this.children.push(child);
    child.setConnected(this.isConnected);
    return child;
  }

  setOwnerDocument(doc) {
    this.ownerDocument = doc;
    for (const child of this.children) child.setOwnerDocument(doc);
    if (this.closedShadowRoot) this.closedShadowRoot.setOwnerDocument(doc);
  }

  setConnected(connected) {
    this.isConnected = connected;
    for (const child of this.children) child.setConnected(connected);
    if (this.shadowRoot) this.shadowRoot.setConnected(connected);
    if (this.closedShadowRoot) this.closedShadowRoot.setConnected(connected);
    if (this.contentDocument && this.contentDocument.root) {
      this.contentDocument.root.setConnected(connected);
    }
  }

  getBoundingClientRect() {
    return this.rect;
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (matchesSelector(current, selector)) return current;
      current = current.parentElement;
    }
    return null;
  }

  querySelectorAll(selector) {
    const results = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (matchesSelector(child, selector)) results.push(child);
        visit(child);
      }
    };
    visit(this);
    return results;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

class FakeDocument extends FakeEventTarget {
  constructor() {
    super();
    this.nodeType = 9;
    this.designMode = "off";
    this.activeElement = null;
    this.fullscreenElement = null;
    this.defaultView = null;
    this.root = new FakeElement("BODY", this);
    this.root.isConnected = true;
    this.body = this.root;
    this.documentElement = this.root;
  }

  createElement(tagName) {
    return new FakeElement(tagName, this);
  }

  querySelectorAll(selector) {
    return this.root.querySelectorAll(selector);
  }

  querySelector(selector) {
    return this.root.querySelector(selector);
  }
}

class FakeVideo extends FakeElement {
  constructor(ownerDocument, props = {}) {
    const { currentTime = 0, duration = 60, paused = true, ended = false, playbackRate = 1, ...rest } = props;
    super("VIDEO", ownerDocument, rest);
    this._currentTime = currentTime;
    this.duration = duration;
    this.paused = paused;
    this.ended = ended;
    this.playbackRate = playbackRate;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.playShouldReject = false;
    this.seekShouldThrow = false;
    this.frameCallbacks = [];
    this.requestVideoFrameCallback = (callback) => {
      this.frameCallbacks.push(callback);
      return this.frameCallbacks.length;
    };

    Object.defineProperty(this, "currentTime", {
      get: () => this._currentTime,
      set: (value) => {
        if (this.seekShouldThrow) throw new Error("Seek failed");
        this._currentTime = value;
      },
      configurable: true,
      enumerable: true,
    });
  }

  play() {
    this.playCalls += 1;
    if (this.playShouldReject) return Promise.reject(new Error("Playback blocked"));
    this.paused = false;
    this.ended = false;
    return Promise.resolve();
  }

  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }

  emitVideoFrame(mediaTime) {
    const callbacks = this.frameCallbacks.splice(0);
    for (const callback of callbacks) {
      callback(0, { mediaTime });
    }
  }
}

function createFakeChrome(initialStore = {}) {
  const store = { ...initialStore };
  const onChangedListeners = [];
  const pendingGets = [];
  let failNextGet = false;
  let failNextSet = false;
  let deferNextGet = false;

  const chrome = {
    runtime: { lastError: undefined },
    dom: {
      openOrClosedShadowRoot(element) {
        return element && element.closedShadowRoot ? element.closedShadowRoot : null;
      },
    },
    storage: {
      local: {
        get(defaults, callback) {
          const result = {};

          if (defaults && typeof defaults === "object" && !Array.isArray(defaults)) {
            for (const key of Object.keys(defaults)) {
              result[key] = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : defaults[key];
            }
          } else if (typeof defaults === "string") {
            if (Object.prototype.hasOwnProperty.call(store, defaults)) result[defaults] = store[defaults];
          } else if (Array.isArray(defaults)) {
            for (const key of defaults) {
              if (Object.prototype.hasOwnProperty.call(store, key)) result[key] = store[key];
            }
          } else {
            Object.assign(result, store);
          }

          const respond = () => {
            if (failNextGet) {
              failNextGet = false;
              chrome.runtime.lastError = { message: "get failed" };
              callback(result);
              chrome.runtime.lastError = undefined;
              return;
            }

            callback(result);
          };

          if (deferNextGet) {
            deferNextGet = false;
            pendingGets.push(respond);
            return;
          }

          respond();
        },

        set(items, callback) {
          if (failNextSet) {
            failNextSet = false;
            chrome.runtime.lastError = { message: "set failed" };
            if (callback) callback();
            chrome.runtime.lastError = undefined;
            return;
          }

          const changes = {};
          for (const key of Object.keys(items)) {
            const oldValue = store[key];
            store[key] = items[key];
            changes[key] = { oldValue, newValue: items[key] };
          }

          if (callback) callback();
          for (const listener of onChangedListeners.slice()) {
            listener(changes, "local");
          }
        },
      },
      onChanged: {
        addListener(listener) {
          onChangedListeners.push(listener);
        },
        removeListener(listener) {
          const index = onChangedListeners.indexOf(listener);
          if (index >= 0) onChangedListeners.splice(index, 1);
        },
      },
    },
  };

  return {
    chrome,
    store,
    failNextGet() {
      failNextGet = true;
    },
    failNextSet() {
      failNextSet = true;
    },
    deferNextGet() {
      deferNextGet = true;
    },
    flushPendingGets() {
      while (pendingGets.length > 0) {
        pendingGets.shift()();
      }
    },
    setValue(key, value) {
      const oldValue = store[key];
      store[key] = value;
      const changes = { [key]: { oldValue, newValue: value } };
      for (const listener of onChangedListeners.slice()) {
        listener(changes, "local");
      }
    },
  };
}

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...names) {
    for (const name of names) this.values.add(name);
  }

  remove(...names) {
    for (const name of names) this.values.delete(name);
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }

    if (force) {
      this.values.add(name);
      return true;
    }

    this.values.delete(name);
    return false;
  }

  contains(name) {
    return this.values.has(name);
  }
}

class FakePopupElement {
  constructor(id, props = {}) {
    this.id = id;
    this.textContent = "";
    this.value = "";
    this.disabled = false;
    this.classList = new FakeClassList();
    this.listeners = new Map();
    Object.assign(this, props);
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  dispatchEvent(type, event = {}) {
    const listeners = this.listeners.get(type) || [];
    let result;
    for (const listener of listeners.slice()) {
      result = listener.call(this, event);
    }
    return result;
  }
}

function createPopupDocument() {
  const elements = {
    "seek-interval": new FakePopupElement("seek-interval", { value: "5" }),
    "frame-step": new FakePopupElement("frame-step", { value: "1" }),
    "playback-rate": new FakePopupElement("playback-rate", { value: "1" }),
    "enabled-toggle": new FakePopupElement("enabled-toggle", { checked: true }),
    "enabled-state": new FakePopupElement("enabled-state", { textContent: "On" }),
    status: new FakePopupElement("status"),
    "rewind-detail": new FakePopupElement("rewind-detail"),
    "forward-detail": new FakePopupElement("forward-detail"),
    "interval-help": new FakePopupElement("interval-help"),
    "frame-help": new FakePopupElement("frame-help"),
    "speed-help": new FakePopupElement("speed-help"),
    "frame-back-detail": new FakePopupElement("frame-back-detail"),
    "frame-forward-detail": new FakePopupElement("frame-forward-detail"),
  };

  return {
    elements,
    getElementById(id) {
      return elements[id] || null;
    },
  };
}

function createFakeTimers() {
  let nextId = 1;
  const timers = new Map();

  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    runAll() {
      for (const [id, timer] of Array.from(timers.entries())) {
        timers.delete(id);
        timer.fn();
      }
    },
    pendingCount() {
      return timers.size;
    },
  };
}

function createContentContext({ document, chrome, timers = null }) {
  const windowTarget = new FakeEventTarget();
  const sandbox = {
    document,
    chrome,
    console,
    Event: FakeEvent,
    addEventListener: windowTarget.addEventListener.bind(windowTarget),
    removeEventListener: windowTarget.removeEventListener.bind(windowTarget),
    dispatchEvent: windowTarget.dispatchEvent.bind(windowTarget),
    innerWidth: 1280,
    innerHeight: 720,
    getComputedStyle: (element) => element.computedStyle || { display: "block", visibility: "visible" },
  };
  if (timers) {
    sandbox.setTimeout = timers.setTimeout;
    sandbox.clearTimeout = timers.clearTimeout;
  }

  sandbox.window = sandbox;
  document.defaultView = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(settingsSource, sandbox, { filename: "settings.js" });
  vm.runInContext(contentSource, sandbox, { filename: "content.js" });

  return { sandbox, windowTarget };
}

function createPopupContext({ document, chrome, timers }) {
  const sandbox = {
    document,
    chrome,
    console,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  };

  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(settingsSource, sandbox, { filename: "settings.js" });
  vm.runInContext(popupSource, sandbox, { filename: "popup.js" });

  return sandbox;
}

function flushPromises() {
  return new Promise((resolve) => setImmediate(resolve));
}

module.exports = {
  FakeEvent,
  FakeEventTarget,
  FakeDocument,
  FakeElement,
  FakeVideo,
  FakeClassList,
  FakePopupElement,
  createFakeChrome,
  createFakeTimers,
  createPopupDocument,
  createContentContext,
  createPopupContext,
  flushPromises,
  settingsSource,
  contentSource,
  popupSource,
  projectRoot,
};
