"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { FakeEvent } = require("./helpers/fake-dom.js");
const {
  FakeOverlayElement,
  FakeOverlayDocument,
  FakeResizeObserver,
  createOverlayHarness,
} = require("./helpers/fake-overlay-dom.js");

function setup({ store = {}, fullscreenElement = null, ...videoProps } = {}) {
  const document = new FakeOverlayDocument();
  const video = new FakeOverlayElement("video", document, { controls: true, ...videoProps });
  const harness = createOverlayHarness({ document, videos: [video], store, fullscreenElement });
  const host = harness.getHostFor(video);
  const bar = harness.getBar(host);
  return { document, video, harness, host, bar };
}

test("creates a bottom control bar overlay and hides native controls", () => {
  const { video, harness, host, bar } = setup();

  assert.ok(host);
  assert.equal(host.parentNode, harness.document.body);
  assert.equal(host.tagName, "CVC-OVERLAY");
  assert.ok(host.shadowRoot);
  assert.equal(host.style.getPropertyValue("position"), "fixed");
  assert.equal(host.style.getPropertyValue("z-index"), "2147483647");
  assert.equal(host.style.getPropertyValue("pointer-events"), "none");
  assert.equal(host.style.getPropertyValue("display"), "block");
  assert.equal(host.style.getPropertyValue("left"), "0px");
  assert.equal(host.style.getPropertyValue("top"), "0px");
  assert.equal(host.style.getPropertyValue("width"), "640px");
  assert.equal(host.style.getPropertyValue("height"), "360px");
  assert.equal(host.style.getPropertyValue("border-radius"), "0 0 0px 0px");

  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);

  assert.equal(bar.getAttribute("role"), "group");
  assert.equal(bar.getAttribute("aria-label"), "Custom video controls");

  const style = host.shadowRoot.children.find((child) => child.tagName === "STYLE");
  assert.ok(style);
  assert.match(style.textContent, /\.cvc-bar\s*\{/);
  assert.match(style.textContent, /\.cvc-bar\.is-replacement\s*\{/);
  assert.match(style.textContent, /bottom:\s*0;/);
  assert.match(style.textContent, /pointer-events:\s*auto;/);

  const buttons = harness.getButtons(bar);
  assert.equal(buttons.length, 5);
  assert.deepEqual(
    buttons.map((button) => button.getAttribute("aria-label")),
    [
      "Rewind 5 seconds",
      "Step back 1 frame",
      "Play",
      "Step forward 1 frame",
      "Forward 5 seconds",
    ]
  );
  const frameSelect = harness.getSelect(bar);
  assert.ok(frameSelect);
  assert.equal(frameSelect.getAttribute("aria-label"), "Frame step");
  assert.equal(frameSelect.value, "1");
  assert.deepEqual(
    frameSelect.children.map((option) => option.value),
    ["1", "5", "10", "15", "30"]
  );
  assert.deepEqual(
    frameSelect.children.map((option) => option.textContent),
    ["1 frame", "5 frames", "10 frames", "15 frames", "30 frames"]
  );

  const seekSelect = harness.getSelectByLabel(bar, "Seek interval");
  assert.ok(seekSelect);
  assert.equal(seekSelect.value, "5");
  assert.deepEqual(
    seekSelect.children.map((option) => option.value),
    ["1", "3", "5", "10"]
  );
  assert.deepEqual(
    seekSelect.children.map((option) => option.textContent),
    ["1s", "3s", "5s", "10s"]
  );

  const speedSelect = harness.getSelectByLabel(bar, "Playback speed");
  assert.ok(speedSelect);
  assert.equal(speedSelect.value, "1");
  assert.deepEqual(
    speedSelect.children.map((option) => option.value),
    ["1", "1.1", "1.15", "1.2", "1.25"]
  );
  assert.deepEqual(
    speedSelect.children.map((option) => option.textContent),
    ["1x", "1.1x", "1.15x", "1.2x", "1.25x"]
  );
  assert.equal(harness.getSelects(bar).length, 3);
});

test("replaces detected original player controls at their exact position and restores them when disabled", () => {
  const document = new FakeOverlayDocument();
  const wrapper = new FakeOverlayElement("div", document);
  const video = new FakeOverlayElement("video", document, {
    controls: true,
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  const controls = new FakeOverlayElement("div", document);
  const specs = [
    ["Undo", { left: 100, top: 320, right: 130, bottom: 350, width: 30, height: 30 }],
    ["Skip back", { left: 140, top: 320, right: 170, bottom: 350, width: 30, height: 30 }],
    ["Play", { left: 180, top: 320, right: 210, bottom: 350, width: 30, height: 30 }],
    ["Skip forward", { left: 220, top: 320, right: 250, bottom: 350, width: 30, height: 30 }],
    ["Redo", { left: 260, top: 320, right: 290, bottom: 350, width: 30, height: 30 }],
  ];
  const originalButtons = specs.map(([label, rect]) => {
    const button = new FakeOverlayElement("button", document, { rect });
    button.setAttribute("aria-label", label);
    controls.appendChild(button);
    return button;
  });
  const fullscreenButton = new FakeOverlayElement("button", document, {
    rect: { left: 500, top: 320, right: 530, bottom: 350, width: 30, height: 30 },
  });
  fullscreenButton.setAttribute("aria-label", "Fullscreen");
  controls.appendChild(fullscreenButton);

  wrapper.appendChild(video);
  wrapper.appendChild(controls);
  document.body.appendChild(wrapper);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);
  const bar = harness.getBar(host);

  assert.ok(host);
  assert.ok(bar.classList.contains("is-replacement"));
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");
  assert.equal(host.style.getPropertyValue("width"), "284px");
  assert.equal(host.style.getPropertyValue("height"), "36px");
  assert.equal(host.style.getPropertyValue("border-radius"), "0");

  for (const button of originalButtons) {
    assert.equal(button.style.getPropertyValue("visibility"), "hidden");
    assert.equal(button.style.getPropertyValue("pointer-events"), "none");
  }
  assert.equal(fullscreenButton.style.getPropertyValue("visibility"), "");
  assert.equal(fullscreenButton.style.getPropertyValue("pointer-events"), "");

  const buttons = harness.getButtons(bar);
  assert.equal(buttons.length, 5);
  assert.deepEqual(
    buttons.map((button) => button.getAttribute("aria-label")),
    [
      "Rewind 5 seconds",
      "Step back 1 frame",
      "Play",
      "Step forward 1 frame",
      "Forward 5 seconds",
    ]
  );

  harness.click(harness.getButton(bar, "Play"));
  assert.equal(video.playCalls, 1);
  assert.equal(harness.getButton(bar, "Pause"), buttons[2]);

  harness.fakeChrome.setValue("enabled", false);
  assert.equal(harness.getOverlayHosts().length, 0);
  for (const button of originalButtons) {
    assert.equal(button.style.getPropertyValue("visibility"), "");
    assert.equal(button.style.getPropertyValue("pointer-events"), "");
  }
  assert.equal(fullscreenButton.style.getPropertyValue("visibility"), "");
});

test("does not hide event panel play buttons when replacing original player controls", () => {
  const document = new FakeOverlayDocument();
  const wrapper = new FakeOverlayElement("div", document);
  const video = new FakeOverlayElement("video", document, {
    controls: true,
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  const controls = new FakeOverlayElement("div", document);
  const specs = [
    ["Undo", { left: 100, top: 320, right: 130, bottom: 350, width: 30, height: 30 }],
    ["Skip back", { left: 140, top: 320, right: 170, bottom: 350, width: 30, height: 30 }],
    ["Play", { left: 180, top: 320, right: 210, bottom: 350, width: 30, height: 30 }],
    ["Skip forward", { left: 220, top: 320, right: 250, bottom: 350, width: 30, height: 30 }],
    ["Redo", { left: 260, top: 320, right: 290, bottom: 350, width: 30, height: 30 }],
  ];
  const originalButtons = specs.map(([label, rect]) => {
    const button = new FakeOverlayElement("button", document, { rect });
    button.setAttribute("aria-label", label);
    controls.appendChild(button);
    return button;
  });
  const eventsPanel = new FakeOverlayElement("div", document, { className: "events-panel" });
  const eventButtons = [];
  for (let index = 0; index < 6; index += 1) {
    const button = new FakeOverlayElement("button", document, {
      rect: { left: 10 + index * 40, top: 320, right: 40 + index * 40, bottom: 350, width: 30, height: 30 },
      textContent: `Event ${index + 1} 00:${10 + index * 10}`,
    });
    button.setAttribute("aria-label", `Play event ${index + 1}`);
    eventsPanel.appendChild(button);
    eventButtons.push(button);
  }

  wrapper.appendChild(video);
  wrapper.appendChild(controls);
  wrapper.appendChild(eventsPanel);
  document.body.appendChild(wrapper);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);
  const bar = harness.getBar(host);

  assert.ok(host);
  assert.ok(bar.classList.contains("is-replacement"));
  for (const button of originalButtons) {
    assert.equal(button.style.getPropertyValue("visibility"), "hidden");
  }
  for (const button of eventButtons) {
    assert.equal(button.style.getPropertyValue("visibility"), "");
    assert.equal(button.style.getPropertyValue("pointer-events"), "");
  }
});

test("pan mode keeps the control bar static while the video moves", () => {
  const document = new FakeOverlayDocument();
  const wrapper = new FakeOverlayElement("div", document);
  const video = new FakeOverlayElement("video", document, {
    controls: true,
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  const controls = new FakeOverlayElement("div", document);
  const specs = [
    ["Undo", { left: 100, top: 320, right: 130, bottom: 350, width: 30, height: 30 }],
    ["Skip back", { left: 140, top: 320, right: 170, bottom: 350, width: 30, height: 30 }],
    ["Play", { left: 180, top: 320, right: 210, bottom: 350, width: 30, height: 30 }],
    ["Skip forward", { left: 220, top: 320, right: 250, bottom: 350, width: 30, height: 30 }],
    ["Redo", { left: 260, top: 320, right: 290, bottom: 350, width: 30, height: 30 }],
  ];
  for (const [label, rect] of specs) {
    const button = new FakeOverlayElement("button", document, { rect });
    button.setAttribute("aria-label", label);
    controls.appendChild(button);
  }
  wrapper.appendChild(video);
  wrapper.appendChild(controls);
  document.body.appendChild(wrapper);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);
  const bar = harness.getBar(host);
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.ok(bar.classList.contains("is-replacement"));
  assert.equal(host.style.getPropertyValue("width"), "284px");
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");

  const enableEvent = new FakeEvent("keydown", {
    code: "KeyP",
    key: "p",
    target: document.body,
    _path: [document.body],
  });
  harness.windowTarget.dispatchEvent(enableEvent);
  assert.equal(enableEvent.defaultPrevented, true);
  assert.equal(app.isPanMode(video), true);
  assert.equal(bar.classList.contains("is-replacement"), true);
  assert.equal(host.style.getPropertyValue("width"), "284px");
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");

  document.dispatchEvent(
    new FakeEvent("pointerdown", {
      target: video,
      _path: [video],
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    })
  );
  harness.windowTarget.dispatchEvent(
    new FakeEvent("pointermove", {
      target: video,
      _path: [video],
      pointerId: 1,
      clientX: 130,
      clientY: 140,
    })
  );
  harness.windowTarget.dispatchEvent(
    new FakeEvent("pointerup", {
      target: video,
      _path: [video],
      pointerId: 1,
      clientX: 130,
      clientY: 140,
    })
  );
  assert.equal(video.style.getPropertyValue("translate"), "30px 40px");
  assert.equal(app.isVideoMoved(video), true);

  video.rect = { left: 30, top: 40, right: 670, bottom: 400, width: 640, height: 360 };
  document.dispatchEvent(new FakeEvent("cvc-video-transform", { target: document }));
  harness.flushSync();
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");
  assert.equal(host.style.getPropertyValue("width"), "284px");

  const disableEvent = new FakeEvent("keydown", {
    code: "KeyP",
    key: "p",
    target: document.body,
    _path: [document.body],
  });
  harness.windowTarget.dispatchEvent(disableEvent);
  assert.equal(disableEvent.defaultPrevented, true);
  assert.equal(app.isPanMode(video), false);
  assert.equal(app.isVideoMoved(video), false);
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(bar.classList.contains("is-replacement"), true);
  assert.equal(host.style.getPropertyValue("width"), "284px");
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");

  video.rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  document.dispatchEvent(new FakeEvent("cvc-video-transform", { target: document }));
  harness.flushSync();
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");

  harness.windowTarget.dispatchEvent(
    new FakeEvent("keydown", {
      code: "KeyP",
      key: "p",
      target: document.body,
      _path: [document.body],
    })
  );
  document.dispatchEvent(
    new FakeEvent("pointerdown", {
      target: video,
      _path: [video],
      button: 0,
      pointerId: 1,
      clientX: 200,
      clientY: 200,
    })
  );
  harness.windowTarget.dispatchEvent(
    new FakeEvent("pointermove", {
      target: video,
      _path: [video],
      pointerId: 1,
      clientX: 210,
      clientY: 220,
    })
  );
  harness.windowTarget.dispatchEvent(
    new FakeEvent("pointerup", {
      target: video,
      _path: [video],
      pointerId: 1,
      clientX: 210,
      clientY: 220,
    })
  );
  assert.equal(video.style.getPropertyValue("translate"), "10px 20px");

  document.dispatchEvent(
    new FakeEvent("dblclick", {
      target: video,
      _path: [video],
      clientX: 100,
      clientY: 100,
    })
  );
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(app.isVideoMoved(video), false);

  harness.windowTarget.dispatchEvent(
    new FakeEvent("keydown", {
      code: "KeyP",
      key: "p",
      target: document.body,
      _path: [document.body],
    })
  );
  assert.equal(app.isPanMode(video), false);
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(bar.classList.contains("is-replacement"), true);
  assert.equal(host.style.getPropertyValue("width"), "284px");
  assert.equal(host.style.getPropertyValue("left"), "53px");
  assert.equal(host.style.getPropertyValue("top"), "317px");
});

test("fallback bottom bar stays static while the video is moved", () => {
  const document = new FakeOverlayDocument();
  const video = new FakeOverlayElement("video", document, {
    controls: true,
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  document.body.appendChild(video);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);
  const bar = harness.getBar(host);

  assert.equal(host.style.getPropertyValue("left"), "0px");
  assert.equal(host.style.getPropertyValue("top"), "0px");
  assert.equal(host.style.getPropertyValue("width"), "640px");
  assert.equal(host.style.getPropertyValue("height"), "360px");

  harness.windowTarget.dispatchEvent(
    new FakeEvent("keydown", {
      code: "KeyP",
      key: "p",
      target: document.body,
      _path: [document.body],
    })
  );
  document.dispatchEvent(
    new FakeEvent("pointerdown", {
      target: video,
      _path: [video],
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    })
  );
  harness.windowTarget.dispatchEvent(
    new FakeEvent("pointermove", {
      target: video,
      _path: [video],
      pointerId: 1,
      clientX: 130,
      clientY: 140,
    })
  );
  harness.windowTarget.dispatchEvent(
    new FakeEvent("pointerup", {
      target: video,
      _path: [video],
      pointerId: 1,
      clientX: 130,
      clientY: 140,
    })
  );
  assert.equal(video.style.getPropertyValue("translate"), "30px 40px");

  video.rect = { left: 30, top: 40, right: 670, bottom: 400, width: 640, height: 360 };
  document.dispatchEvent(new FakeEvent("cvc-video-transform", { target: document }));
  harness.flushSync();
  assert.equal(host.style.getPropertyValue("left"), "0px");
  assert.equal(host.style.getPropertyValue("top"), "0px");
  assert.equal(host.style.getPropertyValue("width"), "640px");
  assert.equal(host.style.getPropertyValue("height"), "360px");
  assert.equal(bar.classList.contains("is-replacement"), false);

  harness.windowTarget.dispatchEvent(
    new FakeEvent("keydown", {
      code: "KeyP",
      key: "p",
      target: document.body,
      _path: [document.body],
    })
  );
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(harness.sandbox.CustomVideoControlsApp.isVideoMoved(video), false);
  video.rect = { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 };
  document.dispatchEvent(new FakeEvent("cvc-video-transform", { target: document }));
  harness.flushSync();
  assert.equal(host.style.getPropertyValue("left"), "0px");
  assert.equal(host.style.getPropertyValue("top"), "0px");
});

test("detects original role=button and class-only controls and restores them when the video is removed", () => {
  const document = new FakeOverlayDocument();
  const wrapper = new FakeOverlayElement("div", document);
  const video = new FakeOverlayElement("video", document, { controls: true });
  const controls = new FakeOverlayElement("div", document);
  const labels = ["Undo", "Skip back", "Play", "Skip forward", "Redo"];
  const originalButtons = labels.map((label, index) => {
    const button = new FakeOverlayElement("div", document, {
      rect: { left: 100 + index * 40, top: 320, right: 130 + index * 40, bottom: 350, width: 30, height: 30 },
    });
    button.setAttribute("role", "button");
    if (index === 0) {
      button.className = "undo-button";
    } else {
      button.setAttribute("aria-label", label);
    }
    controls.appendChild(button);
    return button;
  });

  wrapper.appendChild(video);
  wrapper.appendChild(controls);
  document.body.appendChild(wrapper);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);
  const bar = harness.getBar(host);

  assert.ok(host);
  assert.ok(bar.classList.contains("is-replacement"));
  for (const button of originalButtons) {
    assert.equal(button.style.getPropertyValue("visibility"), "hidden");
  }

  document.body.removeChild(wrapper);
  harness.triggerMutation([], [wrapper]);
  assert.equal(harness.getOverlayHosts().length, 0);
  for (const button of originalButtons) {
    assert.equal(button.style.getPropertyValue("visibility"), "");
    assert.equal(button.style.getPropertyValue("pointer-events"), "");
  }
});

test("tracks the video rectangle on scroll, resize, and ResizeObserver updates", () => {
  const { video, harness, host } = setup({
    rect: { left: 10, top: 20, right: 650, bottom: 380, width: 640, height: 360 },
  });

  assert.equal(host.style.getPropertyValue("left"), "10px");
  assert.equal(host.style.getPropertyValue("top"), "20px");
  assert.equal(host.style.getPropertyValue("width"), "640px");
  assert.equal(host.style.getPropertyValue("height"), "360px");

  video.rect = { left: 30, top: 40, right: 430, bottom: 265, width: 400, height: 225 };
  harness.scroll();
  assert.equal(host.style.getPropertyValue("left"), "30px");
  assert.equal(host.style.getPropertyValue("top"), "40px");
  assert.equal(host.style.getPropertyValue("width"), "400px");
  assert.equal(host.style.getPropertyValue("height"), "225px");

  video.rect = { left: 50, top: 60, right: 450, bottom: 285, width: 400, height: 225 };
  harness.windowTarget.dispatchEvent(new FakeEvent("resize", { target: harness.sandbox }));
  assert.equal(host.style.getPropertyValue("left"), "50px");
  assert.equal(host.style.getPropertyValue("top"), "60px");

  video.rect = { left: 70, top: 80, right: 570, bottom: 380, width: 500, height: 300 };
  FakeResizeObserver.instances[0].trigger();
  assert.equal(host.style.getPropertyValue("left"), "70px");
  assert.equal(host.style.getPropertyValue("width"), "500px");

  video.computedStyle = {
    display: "block",
    visibility: "visible",
    borderBottomLeftRadius: "12px",
    borderBottomRightRadius: "4px",
  };
  harness.scroll();
  assert.equal(host.style.getPropertyValue("border-radius"), "0 0 12px 4px");

  video.computedStyle = {
    display: "block",
    visibility: "hidden",
    borderBottomLeftRadius: "12px",
    borderBottomRightRadius: "4px",
  };
  harness.scroll();
  assert.equal(host.style.getPropertyValue("display"), "none");

  video.computedStyle = {
    display: "block",
    visibility: "visible",
    borderBottomLeftRadius: "12px",
    borderBottomRightRadius: "4px",
  };
  harness.scroll();
  assert.equal(host.style.getPropertyValue("display"), "block");

  video.rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  harness.scroll();
  assert.equal(host.style.getPropertyValue("display"), "none");

  video.rect = { left: 5, top: 6, right: 105, bottom: 106, width: 100, height: 100 };
  harness.scroll();
  assert.equal(host.style.getPropertyValue("display"), "block");
  assert.equal(host.style.getPropertyValue("left"), "5px");
});

test("play/pause toggle reflects state and controls playback", () => {
  const { video, harness, bar } = setup();
  const playPause = harness.getButton(bar, "Play");

  assert.ok(playPause);
  assert.equal(harness.getButton(bar, "Pause"), null);
  assert.equal(playPause.disabled, false);
  assert.equal(playPause.classList.contains("is-primary"), false);
  const playIconPath = playPause.children[0].children[0].getAttribute("d");

  const playEvent = harness.click(playPause);
  assert.equal(playEvent.defaultPrevented, true);
  assert.equal(playEvent.propagationStopped, true);
  assert.equal(video.playCalls, 1);
  assert.equal(video.paused, false);
  assert.equal(playPause.getAttribute("aria-label"), "Pause");
  assert.equal(playPause.title, "Pause");
  assert.notEqual(playPause.children[0].children[0].getAttribute("d"), playIconPath);
  assert.equal(harness.getButton(bar, "Play"), null);

  const pauseEvent = harness.click(playPause);
  assert.equal(pauseEvent.defaultPrevented, true);
  assert.equal(pauseEvent.propagationStopped, true);
  assert.equal(video.pauseCalls, 1);
  assert.equal(video.paused, true);
  assert.equal(playPause.getAttribute("aria-label"), "Play");
  assert.equal(playPause.title, "Play");
  assert.equal(playPause.children[0].children[0].getAttribute("d"), playIconPath);

  video.paused = false;
  video.emit("play");
  assert.equal(playPause.getAttribute("aria-label"), "Pause");

  video.paused = true;
  video.ended = true;
  video.emit("ended");
  assert.equal(playPause.getAttribute("aria-label"), "Play");
});

test("keeps play enabled when play() rejects", async () => {
  const { video, harness, bar } = setup();
  video.playShouldReject = true;
  const play = harness.getButton(bar, "Play");

  harness.click(play);
  assert.equal(video.playCalls, 1);
  assert.equal(video.paused, true);
  assert.equal(play.disabled, false);
  assert.equal(play.getAttribute("aria-label"), "Play");
  await new Promise((resolve) => setImmediate(resolve));
});

test("rewind and forward buttons seek by the configured interval and update labels", () => {
  const { video, harness, bar } = setup({
    currentTime: 30,
    duration: 60,
    store: { seekSeconds: 10 },
  });
  const rewind = harness.getButton(bar, "Rewind 10 seconds");
  const forward = harness.getButton(bar, "Forward 10 seconds");

  assert.ok(rewind);
  assert.ok(forward);
  const rewindEvent = harness.click(rewind);
  assert.equal(rewindEvent.defaultPrevented, true);
  assert.equal(rewindEvent.propagationStopped, true);
  assert.equal(video.currentTime, 20);

  harness.click(forward);
  assert.equal(video.currentTime, 30);

  video.currentTime = 55;
  harness.click(forward);
  assert.equal(video.currentTime, 60);

  video.currentTime = 3;
  harness.click(rewind);
  assert.equal(video.currentTime, 0);

  harness.fakeChrome.setValue("seekSeconds", 1);
  const rewindOne = harness.getButton(bar, "Rewind 1 second");
  const forwardOne = harness.getButton(bar, "Forward 1 second");
  assert.ok(rewindOne);
  assert.ok(forwardOne);
  video.currentTime = 10;
  harness.click(rewindOne);
  assert.equal(video.currentTime, 9);
  harness.click(forwardOne);
  assert.equal(video.currentTime, 10);

  harness.fakeChrome.setValue("seekSeconds", 7);
  assert.ok(harness.getButton(bar, "Rewind 5 seconds"));
  harness.fakeChrome.setValue("seekSeconds", 10);
  assert.ok(harness.getButton(bar, "Rewind 10 seconds"));
  harness.fakeChrome.setValue("seekSeconds", undefined);
  assert.ok(harness.getButton(bar, "Rewind 5 seconds"));
});

test("frame step buttons step by frames and follow persisted settings", () => {
  const { video, harness, bar } = setup({ currentTime: 0, duration: 60 });
  assert.equal(harness.getSelect(bar).value, "1");
  const back = harness.getButton(bar, "Step back 1 frame");
  const forward = harness.getButton(bar, "Step forward 1 frame");
  assert.ok(back);
  assert.ok(forward);

  harness.click(forward);
  assert.equal(video.currentTime, 1 / 30);
  harness.click(back);
  assert.equal(video.currentTime, 0);

  harness.sandbox.CustomVideoControlsApp.setFrameStepFrames(10);
  assert.equal(harness.sandbox.CustomVideoControlsApp.getFrameStepFrames(), 10);
  assert.equal(harness.fakeChrome.store.frameStepFrames, 10);
  const backTen = harness.getButton(bar, "Step back 10 frames");
  const forwardTen = harness.getButton(bar, "Step forward 10 frames");
  assert.ok(backTen);
  assert.ok(forwardTen);
  harness.click(forwardTen);
  assert.equal(video.currentTime, 10 / 30);
  harness.click(backTen);
  assert.equal(video.currentTime, 0);

  harness.sandbox.CustomVideoControlsApp.setFrameStepFrames(7);
  assert.equal(harness.sandbox.CustomVideoControlsApp.getFrameStepFrames(), 1);
  assert.equal(harness.fakeChrome.store.frameStepFrames, 1);
  assert.ok(harness.getButton(bar, "Step back 1 frame"));

  harness.fakeChrome.setValue("frameStepFrames", 15);
  assert.ok(harness.getButton(bar, "Step back 15 frames"));
  harness.click(harness.getButton(bar, "Step forward 15 frames"));
  assert.equal(video.currentTime, 15 / 30);

  harness.sandbox.CustomVideoControlsApp.setFrameStepFrames(30);
  assert.equal(harness.fakeChrome.store.frameStepFrames, 30);
  assert.ok(harness.getButton(bar, "Step back 30 frames"));
});

test("frame step select in the bar updates settings, labels, and frame stepping", () => {
  const { video, harness, bar } = setup({
    currentTime: 0,
    duration: 60,
    store: { frameStepFrames: 5 },
  });
  const select = harness.getSelect(bar);
  assert.ok(select);
  assert.equal(select.value, "5");
  assert.equal(select.title, "Frame step: 5 frames");

  const changeEvent = harness.changeSelect(select, "15");
  assert.equal(changeEvent.propagationStopped, true);
  assert.equal(harness.fakeChrome.store.frameStepFrames, 15);
  assert.equal(harness.sandbox.CustomVideoControlsApp.getFrameStepFrames(), 15);
  assert.equal(select.value, "15");
  assert.equal(select.title, "Frame step: 15 frames");
  assert.ok(harness.getButton(bar, "Step back 15 frames"));
  assert.ok(harness.getButton(bar, "Step forward 15 frames"));

  harness.click(harness.getButton(bar, "Step forward 15 frames"));
  assert.equal(video.currentTime, 15 / 30);

  harness.changeSelect(select, "7");
  assert.equal(harness.fakeChrome.store.frameStepFrames, 1);
  assert.equal(select.value, "1");
  assert.ok(harness.getButton(bar, "Step back 1 frame"));

  harness.fakeChrome.setValue("frameStepFrames", 30);
  assert.equal(select.value, "30");
  assert.equal(select.title, "Frame step: 30 frames");
});

test("seek interval select in the bar updates settings, labels, and seeking", () => {
  const { video, harness, bar } = setup({
    currentTime: 30,
    duration: 60,
    store: { seekSeconds: 5 },
  });
  const select = harness.getSelectByLabel(bar, "Seek interval");
  assert.ok(select);
  assert.equal(select.value, "5");
  assert.equal(select.title, "Seek interval: 5 seconds");

  const changeEvent = harness.changeSelect(select, "3");
  assert.equal(changeEvent.propagationStopped, true);
  assert.equal(harness.fakeChrome.store.seekSeconds, 3);
  assert.equal(harness.sandbox.CustomVideoControlsApp.getSeekSeconds(), 3);
  assert.equal(select.value, "3");
  assert.equal(select.title, "Seek interval: 3 seconds");
  assert.ok(harness.getButton(bar, "Rewind 3 seconds"));
  assert.ok(harness.getButton(bar, "Forward 3 seconds"));

  harness.click(harness.getButton(bar, "Rewind 3 seconds"));
  assert.equal(video.currentTime, 27);
  harness.click(harness.getButton(bar, "Forward 3 seconds"));
  assert.equal(video.currentTime, 30);

  harness.changeSelect(select, "7");
  assert.equal(harness.fakeChrome.store.seekSeconds, 5);
  assert.equal(select.value, "5");
  assert.ok(harness.getButton(bar, "Rewind 5 seconds"));

  harness.fakeChrome.setValue("seekSeconds", 10);
  assert.equal(select.value, "10");
  assert.equal(select.title, "Seek interval: 10 seconds");
});

test("playback speed select in the bar updates settings and video playbackRate", () => {
  const { video, harness, bar } = setup({
    currentTime: 30,
    duration: 60,
    store: { playbackRate: 1 },
  });
  const select = harness.getSelectByLabel(bar, "Playback speed");
  assert.ok(select);
  assert.equal(select.value, "1");
  assert.equal(select.title, "Playback speed: 1x");

  const changeEvent = harness.changeSelect(select, "1.25");
  assert.equal(changeEvent.propagationStopped, true);
  assert.equal(harness.fakeChrome.store.playbackRate, 1.25);
  assert.equal(harness.sandbox.CustomVideoControlsApp.getPlaybackRate(), 1.25);
  assert.equal(video.playbackRate, 1.25);
  assert.equal(select.value, "1.25");
  assert.equal(select.title, "Playback speed: 1.25x");
  assert.equal(select.blurCalls, 1);

  harness.changeSelect(select, "9");
  assert.equal(harness.fakeChrome.store.playbackRate, 1);
  assert.equal(video.playbackRate, 1);
  assert.equal(select.value, "1");
  assert.equal(select.title, "Playback speed: 1x");

  harness.fakeChrome.setValue("playbackRate", 1.15);
  assert.equal(video.playbackRate, 1.15);
  assert.equal(select.value, "1.15");
  assert.equal(select.title, "Playback speed: 1.15x");
});

test("frame stepping pauses playback before seeking", () => {
  const { video, harness, bar } = setup({ currentTime: 5, duration: 60 });
  video.paused = false;
  video.emit("play");
  const forward = harness.getButton(bar, "Step forward 1 frame");

  harness.click(forward);
  assert.equal(video.pauseCalls, 1);
  assert.equal(video.paused, true);
  assert.equal(video.currentTime, 5 + 1 / 30);
  assert.ok(harness.getButton(bar, "Play"));
  assert.equal(harness.getButton(bar, "Pause"), null);
});

test("stops pointer and click propagation from the bar", () => {
  const { harness, bar } = setup();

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
    const event = new FakeEvent(type, { target: bar });
    bar.dispatchEvent(event);
    assert.equal(event.propagationStopped, true, `expected ${type} to stop propagation`);
  }

  const button = harness.getButton(bar, "Play");
  const clickEvent = harness.click(button);
  assert.equal(clickEvent.propagationStopped, true);
  assert.equal(clickEvent.defaultPrevented, true);
});

test("syncs labels when settings change from storage or the app API", () => {
  const { harness, bar } = setup({ store: { seekSeconds: 5, frameStepFrames: 5 } });

  assert.ok(harness.getButton(bar, "Rewind 5 seconds"));
  assert.ok(harness.getButton(bar, "Step back 5 frames"));
  assert.equal(harness.getSelect(bar).value, "5");
  const seekSelect = harness.getSelectByLabel(bar, "Seek interval");
  assert.equal(seekSelect.value, "5");

  harness.fakeChrome.setValue("seekSeconds", 10);
  harness.fakeChrome.setValue("frameStepFrames", 30);
  assert.ok(harness.getButton(bar, "Rewind 10 seconds"));
  assert.ok(harness.getButton(bar, "Forward 10 seconds"));
  assert.ok(harness.getButton(bar, "Step back 30 frames"));
  assert.ok(harness.getButton(bar, "Step forward 30 frames"));
  assert.equal(harness.getSelect(bar).value, "30");
  assert.equal(seekSelect.value, "10");

  harness.sandbox.CustomVideoControlsApp.setFrameStepFrames(10);
  assert.ok(harness.getButton(bar, "Step back 10 frames"));
  assert.equal(harness.fakeChrome.store.frameStepFrames, 10);
  assert.equal(harness.getSelect(bar).value, "10");
});

test("re-hides native controls when the video re-enables them", () => {
  const { video, harness } = setup();
  assert.equal(video.controls, false);

  video.controls = true;
  video.emit("pointerover");
  assert.equal(video.controls, false);

  video.controls = true;
  video.emit("focusin");
  assert.equal(video.controls, false);

  video.controls = true;
  harness.triggerMutation([video]);
  assert.equal(video.controls, false);
});

test("creates and removes overlays as videos are added and removed", () => {
  const harness = createOverlayHarness();
  assert.equal(harness.getOverlayHosts().length, 0);

  const first = new FakeOverlayElement("video", harness.document, { controls: true });
  const second = new FakeOverlayElement("video", harness.document, { controls: true });
  harness.document.body.appendChild(first);
  harness.document.body.appendChild(second);
  harness.triggerMutation([first, second]);
  assert.equal(harness.getOverlayHosts().length, 2);
  assert.equal(first.controls, false);
  assert.equal(second.controls, false);

  const firstHost = harness.getHostFor(first);
  const secondHost = harness.getHostFor(second);
  assert.ok(firstHost);
  assert.ok(secondHost);
  assert.notEqual(firstHost, secondHost);

  harness.document.body.removeChild(first);
  harness.triggerMutation([], [first]);
  assert.equal(harness.getOverlayHosts().length, 1);
  assert.equal(firstHost.parentNode, null);
  assert.equal(harness.getHostFor(second), secondHost);

  harness.document.body.removeChild(second);
  harness.scroll();
  assert.equal(harness.getOverlayHosts().length, 0);
  assert.equal(secondHost.parentNode, null);
});

test("moves the overlay into a fullscreen container and back", () => {
  const document = new FakeOverlayDocument();
  const wrapper = new FakeOverlayElement("div", document);
  const video = new FakeOverlayElement("video", document, { controls: true });
  wrapper.appendChild(video);
  document.body.appendChild(wrapper);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);

  assert.ok(host);
  assert.equal(host.parentNode, document.body);

  document.fullscreenElement = wrapper;
  harness.fullscreenChange();
  assert.equal(host.parentNode, wrapper);

  document.fullscreenElement = null;
  harness.fullscreenChange();
  assert.equal(host.parentNode, document.body);
});

test("starts without an overlay when stored disabled", () => {
  const { video, harness } = setup({ store: { enabled: false } });

  assert.equal(harness.getOverlayHosts().length, 0);
  assert.equal(video.controls, true);
  assert.equal(video.classList.contains("cvc-controlled"), false);
});

test("removes the overlay and restores native controls when disabled, then re-enables", () => {
  const { video, harness, host } = setup();
  assert.ok(host);
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);

  harness.fakeChrome.setValue("enabled", false);
  assert.equal(harness.getOverlayHosts().length, 0);
  assert.equal(host.parentNode, null);
  assert.equal(video.controls, true);
  assert.equal(video.classList.contains("cvc-controlled"), false);

  harness.fakeChrome.setValue("enabled", true);
  harness.flushSync();
  const newHost = harness.getHostFor(video);
  assert.ok(newHost);
  assert.equal(newHost.parentNode, harness.document.body);
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);
});

test("toggles overlays through the app API", () => {
  const { video, harness, host } = setup();
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.equal(app.setEnabled(false), false);
  assert.equal(harness.getOverlayHosts().length, 0);
  assert.equal(host.parentNode, null);
  assert.equal(video.controls, true);

  assert.equal(app.setEnabled(true), true);
  harness.flushSync();
  assert.equal(harness.getOverlayHosts().length, 1);
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);
});

test("keeps native controls disabled when the site originally had controls off", () => {
  const { video, harness } = setup({ controls: false });
  assert.equal(video.controls, false);

  harness.fakeChrome.setValue("enabled", false);
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), false);
});

test("creates an overlay for a video inside a closed shadow root", () => {
  const document = new FakeOverlayDocument();
  const shadowHost = new FakeOverlayElement("div", document);
  const shadowRoot = shadowHost.attachShadow({ mode: "closed" });
  const video = new FakeOverlayElement("video", document, { controls: true });
  shadowRoot.appendChild(video);
  document.body.appendChild(shadowHost);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);

  assert.ok(host);
  assert.equal(host.parentNode, document.body);
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);
});

test("falls back to a visible canvas when the video element is hidden", () => {
  const document = new FakeOverlayDocument();
  const wrapper = new FakeOverlayElement("div", document);
  const video = new FakeOverlayElement("video", document, {
    controls: true,
    rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
  });
  const canvas = new FakeOverlayElement("canvas", document, {
    rect: { left: 20, top: 30, right: 660, bottom: 390, width: 640, height: 360 },
  });
  wrapper.appendChild(video);
  wrapper.appendChild(canvas);
  document.body.appendChild(wrapper);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);

  assert.ok(host);
  assert.equal(host.style.getPropertyValue("display"), "block");
  assert.equal(host.style.getPropertyValue("left"), "20px");
  assert.equal(host.style.getPropertyValue("top"), "30px");
  assert.equal(host.style.getPropertyValue("width"), "640px");
  assert.equal(host.style.getPropertyValue("height"), "360px");
});

test("moves the overlay into a modal dialog containing the video", () => {
  const document = new FakeOverlayDocument();
  const dialog = new FakeOverlayElement("dialog", document, { open: true });
  const video = new FakeOverlayElement("video", document, { controls: true });
  dialog.appendChild(video);
  document.body.appendChild(dialog);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);

  assert.ok(host);
  assert.equal(host.parentNode, dialog);

  dialog.open = false;
  document.dispatchEvent(new FakeEvent("toggle", { target: dialog }));
  harness.flushSync();
  assert.equal(host.parentNode, document.body);
});

test("moves the overlay into a fullscreen shadow host containing the video", () => {
  const document = new FakeOverlayDocument();
  const shadowHost = new FakeOverlayElement("div", document);
  const shadowRoot = shadowHost.attachShadow({ mode: "open" });
  const video = new FakeOverlayElement("video", document, { controls: true });
  shadowRoot.appendChild(video);
  document.body.appendChild(shadowHost);
  const harness = createOverlayHarness({ document });
  const host = harness.getHostFor(video);

  assert.ok(host);
  assert.equal(host.parentNode, document.body);

  document.fullscreenElement = shadowHost;
  harness.fullscreenChange();
  assert.equal(host.parentNode, shadowRoot);

  document.fullscreenElement = null;
  harness.fullscreenChange();
  assert.equal(host.parentNode, document.body);
});

test("restores native controls when the video element itself is fullscreen", () => {
  const { document, video, harness, host } = setup();
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);

  document.fullscreenElement = video;
  harness.fullscreenChange();
  assert.equal(video.controls, true);
  assert.equal(video.classList.contains("cvc-controlled"), false);
  assert.equal(host.parentNode, document.body);

  document.fullscreenElement = null;
  harness.fullscreenChange();
  assert.equal(video.controls, false);
  assert.equal(video.classList.contains("cvc-controlled"), true);
});

test("cleans up listeners and observers when a video is removed", () => {
  const { document, video, harness, host } = setup();

  assert.equal(harness.windowTarget.listeners.get("scroll").length, 1);
  assert.equal(harness.windowTarget.listeners.get("resize").length, 1);
  assert.equal(FakeResizeObserver.instances.length, 1);
  assert.equal(FakeResizeObserver.instances[0].targets.length, 1);
  assert.equal(FakeResizeObserver.instances[0].targets[0], video);
  assert.ok(video.listeners.get("play").length > 0);

  document.body.removeChild(video);
  harness.triggerMutation([], [video]);

  assert.equal(host.parentNode, null);
  assert.equal(harness.getOverlayHosts().length, 0);
  assert.equal(harness.windowTarget.listeners.get("scroll").length, 0);
  assert.equal(harness.windowTarget.listeners.get("resize").length, 0);
  assert.equal(FakeResizeObserver.instances[0].targets.length, 0);
  assert.equal(video.listeners.get("play").length, 0);
  assert.equal(video.listeners.get("pause").length, 0);
});

test("does not create overlays for videos inside iframes", () => {
  const harness = createOverlayHarness();
  const frameDocument = new FakeOverlayDocument();
  const frameVideo = new FakeOverlayElement("video", frameDocument, { controls: true });
  frameDocument.body.appendChild(frameVideo);
  const iframe = new FakeOverlayElement("iframe", harness.document, { contentDocument: frameDocument });
  harness.document.body.appendChild(iframe);
  harness.triggerMutation([iframe]);

  assert.equal(harness.getOverlayHosts().length, 0);
  assert.equal(frameVideo.controls, true);
});

test("handles documents without videos", () => {
  const harness = createOverlayHarness();

  assert.equal(harness.getOverlayHosts().length, 0);
  harness.triggerMutation([]);
  harness.scroll();
  harness.fullscreenChange();
  assert.equal(harness.getOverlayHosts().length, 0);
});
