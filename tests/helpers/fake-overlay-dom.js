"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {
  FakeEvent,
  FakeEventTarget,
  FakeClassList,
  createFakeChrome,
  createFakeTimers,
} = require("./fake-dom.js");

const projectRoot = path.resolve(__dirname, "..", "..");
const settingsSource = fs.readFileSync(path.join(projectRoot, "settings.js"), "utf8");
const contentSource = fs.readFileSync(path.join(projectRoot, "content.js"), "utf8");
const overlaySource = fs.readFileSync(path.join(projectRoot, "overlay.js"), "utf8");

function matchesSelector(element, selector) {
  if (selector === "*") return true;
  if (selector === "video") return element.tagName === "VIDEO";
  if (selector === "canvas") return element.tagName === "CANVAS";
  if (selector === "iframe") return element.tagName === "IFRAME";
  if (selector === "button") return element.tagName === "BUTTON";
  if (selector === '[role="button"]') {
    return element.role === "button" || element.getAttribute("role") === "button";
  }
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

  removeProperty(name) {
    this.properties.delete(name);
  }
}

class FakeOverlayElement extends FakeEventTarget {
  constructor(tagName, ownerDocument, props = {}) {
    super();
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.children = [];
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.style = new FakeStyle();
    this.shadowRoot = null;
    this.closedShadowRoot = null;
    this.isConnected = false;
    this.title = "";
    this.disabled = false;
    this.value = "";
    this.type = "";
    this.textContent = "";
    this.rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
    this.controls = false;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = 60;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.blurCalls = 0;
    this.playShouldReject = false;
    this.role = null;
    this.isContentEditable = false;
    this.computedStyle = {
      display: "block",
      visibility: "visible",
      borderBottomLeftRadius: "0px",
      borderBottomRightRadius: "0px",
    };
    Object.assign(this, props);
  }

  set className(value) {
    this.classList = new FakeClassList();
    for (const name of String(value).split(/\s+/).filter(Boolean)) {
      this.classList.add(name);
    }
  }

  get className() {
    return Array.from(this.classList.values).join(" ");
  }

  blur() {
    this.blurCalls += 1;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "class") this.className = value;
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    child.setOwnerDocument(this.ownerDocument);
    this.children.push(child);
    child.setConnected(this.isConnected);
    return child;
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index >= 0) this.children.splice(index, 1);
    child.parentNode = null;
    child.setConnected(false);
    return child;
  }

  get parentElement() {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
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
  }

  attachShadow(options = {}) {
    const shadow = new FakeOverlayElement("#shadow-root", this.ownerDocument, { nodeType: 11 });
    shadow.host = this;
    shadow.isConnected = this.isConnected;
    if (options && options.mode === "closed") {
      this.closedShadowRoot = shadow;
    } else {
      this.shadowRoot = shadow;
    }
    return shadow;
  }

  getBoundingClientRect() {
    return this.rect;
  }

  contains(node) {
    let current = node;
    while (current) {
      if (current === this) return true;
      current = current.parentNode;
    }
    return false;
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

  play() {
    this.playCalls += 1;
    if (this.playShouldReject) return Promise.reject(new Error("Playback blocked"));
    this.paused = false;
    this.ended = false;
    this.dispatchEvent(new FakeEvent("play", { target: this }));
    return Promise.resolve();
  }

  pause() {
    this.pauseCalls += 1;
    this.paused = true;
    this.dispatchEvent(new FakeEvent("pause", { target: this }));
  }

  emit(type) {
    this.dispatchEvent(new FakeEvent(type, { target: this }));
  }
}

class FakeOverlayDocument extends FakeEventTarget {
  constructor() {
    super();
    this.nodeType = 9;
    this.documentElement = new FakeOverlayElement("HTML", this);
    this.body = new FakeOverlayElement("BODY", this);
    this.documentElement.appendChild(this.body);
    this.documentElement.isConnected = true;
    this.body.isConnected = true;
    this.activeElement = null;
    this.fullscreenElement = null;
    this.designMode = "off";
    this.defaultView = null;
    this.readyState = "complete";
  }

  createElement(tagName) {
    return new FakeOverlayElement(tagName, this);
  }

  createElementNS(namespaceURI, tagName) {
    return new FakeOverlayElement(tagName, this, { namespaceURI });
  }

  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }

  querySelector(selector) {
    return this.documentElement.querySelector(selector);
  }
}

class FakeMutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.target = null;
    this.options = null;
    FakeMutationObserver.instances.push(this);
  }

  observe(target, options) {
    this.target = target;
    this.options = options;
  }

  disconnect() {
    this.target = null;
  }

  trigger(mutations) {
    this.callback(mutations);
  }
}
FakeMutationObserver.instances = [];

class FakeResizeObserver {
  constructor(callback) {
    this.callback = callback;
    this.targets = [];
    FakeResizeObserver.instances.push(this);
  }

  observe(target) {
    this.targets.push(target);
  }

  disconnect() {
    this.targets = [];
  }

  trigger() {
    this.callback([]);
  }
}
FakeResizeObserver.instances = [];

function createOverlayHarness({ document: providedDocument = null, videos = [], store = {}, fullscreenElement = null } = {}) {
  FakeMutationObserver.instances.length = 0;
  FakeResizeObserver.instances.length = 0;

  const document = providedDocument || new FakeOverlayDocument();
  document.fullscreenElement = fullscreenElement;

  for (const video of videos) {
    document.body.appendChild(video);
  }

  const fakeChrome = createFakeChrome(store);
  const timers = createFakeTimers();
  const windowTarget = new FakeEventTarget();

  const sandbox = {
    document,
    chrome: fakeChrome.chrome,
    console,
    Event: FakeEvent,
    addEventListener: windowTarget.addEventListener.bind(windowTarget),
    removeEventListener: windowTarget.removeEventListener.bind(windowTarget),
    dispatchEvent: windowTarget.dispatchEvent.bind(windowTarget),
    requestAnimationFrame: (callback) => {
      callback(0);
      return 1;
    },
    cancelAnimationFrame: () => {},
    getComputedStyle: (element) =>
      element.computedStyle || {
        display: "block",
        visibility: "visible",
        borderBottomLeftRadius: "0px",
        borderBottomRightRadius: "0px",
      },
    innerWidth: 1280,
    innerHeight: 720,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    MutationObserver: FakeMutationObserver,
    ResizeObserver: FakeResizeObserver,
  };

  sandbox.window = sandbox;
  document.defaultView = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(settingsSource, sandbox, { filename: "settings.js" });
  vm.runInContext(contentSource, sandbox, { filename: "content.js" });
  vm.runInContext(overlaySource, sandbox, { filename: "overlay.js" });

  function getOverlayHosts() {
    return document.querySelectorAll("*").filter((element) => element.tagName === "CVC-OVERLAY");
  }

  function getHostFor(video) {
    const hosts = getOverlayHosts();
    if (hosts.length === 0) return null;
    const videos = sandbox.CustomVideoControlsApp.getDocumentVideos();
    const index = videos.indexOf(video);
    if (index >= 0 && hosts[index]) return hosts[index];
    return hosts.find((host) => host.parentNode && host.parentNode.contains(video)) || hosts[0] || null;
  }

  function getBar(host) {
    return host && host.shadowRoot ? host.shadowRoot.children.find((child) => child.tagName === "DIV") || null : null;
  }

  function getButtons(bar) {
    return bar ? bar.children.filter((child) => child.tagName === "BUTTON") : [];
  }

  function getSelects(bar) {
    return bar ? bar.children.filter((child) => child.tagName === "SELECT") : [];
  }

  function getSelect(bar) {
    return getSelects(bar)[0] || null;
  }

  function getSelectByLabel(bar, label) {
    return getSelects(bar).find((select) => select.getAttribute("aria-label") === label) || null;
  }

  function getButton(bar, label) {
    return getButtons(bar).find((button) => button.getAttribute("aria-label") === label) || null;
  }

  function click(element) {
    const event = new FakeEvent("click", { target: element });
    element.dispatchEvent(event);
    return event;
  }

  function changeSelect(select, value) {
    select.value = value;
    const event = new FakeEvent("change", { target: select });
    select.dispatchEvent(event);
    return event;
  }

  function flushSync() {
    timers.runAll();
  }

  function triggerMutation(addedNodes = [], removedNodes = []) {
    const observer = FakeMutationObserver.instances[FakeMutationObserver.instances.length - 1];
    if (observer) observer.trigger([{ addedNodes, removedNodes }]);
    flushSync();
  }

  function scroll() {
    windowTarget.dispatchEvent(new FakeEvent("scroll", { target: sandbox }));
  }

  function fullscreenChange() {
    document.dispatchEvent(new FakeEvent("fullscreenchange", { target: document }));
  }

  return {
    document,
    sandbox,
    fakeChrome,
    timers,
    windowTarget,
    getOverlayHosts,
    getHostFor,
    getBar,
    getButtons,
    getSelects,
    getSelect,
    getSelectByLabel,
    getButton,
    click,
    changeSelect,
    flushSync,
    triggerMutation,
    scroll,
    fullscreenChange,
  };
}

module.exports = {
  FakeOverlayElement,
  FakeOverlayDocument,
  FakeMutationObserver,
  FakeResizeObserver,
  createOverlayHarness,
};
