"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const {
  FakeEvent,
  FakeDocument,
  FakeElement,
  FakeVideo,
  createFakeChrome,
  createFakeTimers,
  createContentContext,
  contentSource,
} = require("./helpers/fake-dom.js");

function createHarness({
  document = new FakeDocument(),
  videos = [],
  store = {},
  activeElement = null,
  fullscreenElement = null,
  designMode = "off",
  failGet = false,
  deferGet = false,
  timers = null,
} = {}) {
  document.designMode = designMode;
  if (activeElement) document.activeElement = activeElement;
  if (fullscreenElement) document.fullscreenElement = fullscreenElement;

  for (const video of videos) {
    document.root.appendChild(video);
  }

  const fakeChrome = createFakeChrome(store);
  if (failGet) fakeChrome.failNextGet();
  if (deferGet) fakeChrome.deferNextGet();

  const { sandbox, windowTarget } = createContentContext({ document, chrome: fakeChrome.chrome, timers });

  function press(code, key, props = {}) {
    const target = props.target || document.activeElement || document.root;
    const event = new FakeEvent("keydown", {
      code,
      key,
      keyCode: key ? key.toUpperCase().charCodeAt(0) : 0,
      ...props,
      target,
      _path: [target],
    });
    windowTarget.dispatchEvent(event);
    return event;
  }

  function release(code, key, props = {}) {
    const target = props.target || document.activeElement || document.root;
    const event = new FakeEvent("keyup", {
      code,
      key,
      keyCode: key ? key.toUpperCase().charCodeAt(0) : 0,
      ...props,
      target,
      _path: [target],
    });
    windowTarget.dispatchEvent(event);
    return event;
  }

  function mediaEvent(type, target) {
    const event = new FakeEvent(type, { target, _path: [target] });
    document.dispatchEvent(event);
    return event;
  }

  function blurWindow() {
    windowTarget.dispatchEvent(new FakeEvent("blur", { target: sandbox }));
  }

  function pointer(type, target, props = {}) {
    const event = new FakeEvent(type, {
      target,
      _path: [target],
      button: 0,
      pointerId: 1,
      clientX: 0,
      clientY: 0,
      ...props,
    });
    if (type === "pointerdown" || type === "click" || type === "dblclick") {
      document.dispatchEvent(event);
    } else {
      windowTarget.dispatchEvent(event);
    }
    return event;
  }

  return { document, fakeChrome, sandbox, windowTarget, press, release, mediaEvent, blurWindow, pointer };
}

function makeVideo(document, props = {}) {
  return new FakeVideo(document, props);
}

test("J and L seek by 5 seconds while playing and K toggles playback", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video] });

  const rewindEvent = harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
  assert.equal(rewindEvent.defaultPrevented, true);
  assert.equal(rewindEvent.propagationStopped, true);
  assert.equal(rewindEvent.immediatePropagationStopped, true);

  const forwardEvent = harness.press("KeyL", "l");
  assert.equal(video.currentTime, 20);
  assert.equal(forwardEvent.defaultPrevented, true);

  const pauseEvent = harness.press("KeyK", "k");
  assert.equal(video.paused, true);
  assert.equal(video.pauseCalls, 1);
  assert.equal(pauseEvent.defaultPrevented, true);

  const playEvent = harness.press("KeyK", "k");
  assert.equal(video.paused, false);
  assert.equal(video.playCalls, 1);
  assert.equal(playEvent.defaultPrevented, true);
});

test("J and L step frames by the selected frame step while paused", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  const backEvent = harness.press("KeyJ", "j");
  assert.equal(backEvent.defaultPrevented, true);
  assert.equal(video.paused, true);
  assert.equal(video.duration, 60);
  assert.ok(Math.abs(video.currentTime - (10 - 10 / 30)) < 1e-9);

  const forwardEvent = harness.press("KeyL", "l");
  assert.equal(forwardEvent.defaultPrevented, true);
  assert.equal(video.duration, 60);
  assert.ok(Math.abs(video.currentTime - 10) < 1e-9);

  harness.fakeChrome.setValue("frameStepFrames", 15);
  video.currentTime = 10;
  harness.press("KeyL", "l");
  assert.ok(Math.abs(video.currentTime - (10 + 15 / 30)) < 1e-9);

  video.paused = false;
  video.currentTime = 20;
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
});

test("ArrowLeft and ArrowRight step frames by the selected frame step and pause playback", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  const rightEvent = harness.press("ArrowRight", "ArrowRight");
  assert.equal(rightEvent.defaultPrevented, true);
  assert.equal(rightEvent.propagationStopped, true);
  assert.equal(rightEvent.immediatePropagationStopped, true);
  assert.equal(video.paused, true);
  assert.equal(video.pauseCalls, 1);
  assert.ok(Math.abs(video.currentTime - (10 + 10 / 30)) < 1e-9);

  const leftEvent = harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(leftEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - 10) < 1e-9);

  const keyUp = harness.release("ArrowRight", "ArrowRight");
  assert.equal(keyUp.defaultPrevented, true);

  harness.fakeChrome.setValue("frameStepFrames", 15);
  video.currentTime = 10;
  harness.press("ArrowRight", "ArrowRight");
  assert.ok(Math.abs(video.currentTime - (10 + 15 / 30)) < 1e-9);

  video.currentTime = 0;
  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(video.currentTime, 0);
});

test("Arrow keys click the previous and next event play buttons when an event panel is present", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "events-panel active" });
  const clicked = [];
  const makeEventButton = (label, time, active = false) => {
    const button = new FakeElement("BUTTON", document, {
      className: `event-play${active ? " active" : ""}`,
      textContent: `${label} ${time}`,
    });
    button.click = () => {
      clicked.push(label);
      const [minutes, seconds] = time.split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    panel.appendChild(button);
    return button;
  };
  makeEventButton("Event 1", "00:10");
  makeEventButton("Event 2", "00:20", true);
  makeEventButton("Event 3", "00:30");
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  const rightEvent = harness.press("ArrowRight", "ArrowRight");
  assert.equal(rightEvent.defaultPrevented, true);
  assert.deepEqual(clicked, ["Event 3"]);
  assert.equal(video.currentTime, 30);
  assert.equal(video.pauseCalls, 0);

  const leftEvent = harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(leftEvent.defaultPrevented, true);
  assert.deepEqual(clicked, ["Event 3", "Event 2"]);
  assert.equal(video.currentTime, 20);
});

test("I key clicks the Edit button for the currently selected action tag", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const edited = [];
  const played = [];
  const times = ["00:10", "00:20", "00:30"];
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      played.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    edit.click = () => edited.push(`row-${index + 1}`);
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  const editEvent = harness.press("KeyI", "i");
  assert.equal(editEvent.defaultPrevented, true);
  assert.equal(editEvent.propagationStopped, true);
  assert.deepEqual(edited, ["row-2"]);
  assert.deepEqual(played, []);

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(played, ["row-3"]);
  harness.press("KeyI", "i");
  assert.deepEqual(edited, ["row-2", "row-3"]);

  video.currentTime = 10;
  harness.press("KeyI", "i");
  assert.deepEqual(edited, ["row-2", "row-3", "row-1"]);
});

test("I key does nothing when no event edit button is available", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "event-list" });
  const button = new FakeElement("BUTTON", document, { className: "event-play", textContent: "Event 1 00:10" });
  button.click = () => {};
  panel.appendChild(button);
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  const editEvent = harness.press("KeyI", "i");
  assert.equal(editEvent.defaultPrevented, false);
  assert.equal(editEvent.propagationStopped, false);
});

test("I and D keys do not trigger editing or deleting while typing in an input", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const edited = [];
  const deleted = [];
  const outer = new FakeElement("DIV", document, {
    className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
    textContent: "Event 1 00:10",
  });
  outer.setAttribute("data-event-index", "0");
  const row = new FakeElement("DIV", document, { className: "flex items-center gap-3 border-b px-4 py-3", textContent: "Event 1 00:10" });
  const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
  const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
  const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
  edit.click = () => edited.push("row-1");
  const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
  remove.click = () => deleted.push("row-1");
  actions.appendChild(play);
  actions.appendChild(edit);
  actions.appendChild(remove);
  row.appendChild(actions);
  outer.appendChild(row);
  panel.appendChild(outer);
  document.root.appendChild(panel);
  const input = new FakeElement("INPUT", document, { type: "text" });
  document.root.appendChild(input);
  document.activeElement = input;
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video], activeElement: input });

  const editEvent = harness.press("KeyI", "i", { target: input });
  assert.equal(editEvent.defaultPrevented, false);
  assert.deepEqual(edited, []);

  const deleteEvent = harness.press("KeyD", "d", { target: input });
  assert.equal(deleteEvent.defaultPrevented, false);
  assert.deepEqual(deleted, []);
});

test("D key clicks the Delete button for the currently selected action tag", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const deleted = [];
  const played = [];
  const edited = [];
  const times = ["00:10", "00:20", "00:30"];
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      played.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    edit.click = () => edited.push(`row-${index + 1}`);
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    remove.click = () => deleted.push(`row-${index + 1}`);
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  const deleteEvent = harness.press("KeyD", "d");
  assert.equal(deleteEvent.defaultPrevented, true);
  assert.equal(deleteEvent.propagationStopped, true);
  assert.deepEqual(deleted, ["row-2"]);
  assert.deepEqual(played, []);
  assert.deepEqual(edited, []);

  const repeatEvent = harness.press("KeyD", "d", { repeat: true });
  assert.equal(repeatEvent.defaultPrevented, true);
  assert.deepEqual(deleted, ["row-2"]);

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(played, ["row-3"]);
  harness.press("KeyD", "d");
  assert.deepEqual(deleted, ["row-2", "row-3"]);

  video.currentTime = 10;
  harness.press("KeyD", "d");
  assert.deepEqual(deleted, ["row-2", "row-3", "row-1"]);
});

test("D key does nothing when no event delete button is available", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const outer = new FakeElement("DIV", document, {
    className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
    textContent: "Event 1 00:10",
  });
  outer.setAttribute("data-event-index", "0");
  const row = new FakeElement("DIV", document, { className: "flex items-center gap-3 border-b px-4 py-3", textContent: "Event 1 00:10" });
  const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
  const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
  const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
  actions.appendChild(play);
  actions.appendChild(edit);
  row.appendChild(actions);
  outer.appendChild(row);
  panel.appendChild(outer);
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  const deleteEvent = harness.press("KeyD", "d");
  assert.equal(deleteEvent.defaultPrevented, false);
  assert.equal(deleteEvent.propagationStopped, false);
});

test("clicking the field position pitch automatically clicks Save event once it is enabled", () => {
  const document = new FakeDocument();
  const saved = [];
  const modal = new FakeElement("DIV", document, { className: "modal" });
  const fieldPosition = new FakeElement("DIV", document, { className: "mt-1 w-full max-w-[200px]" });
  const pitchWrapper = new FakeElement("DIV", document, {
    className: "w-full",
    textContent: "Click on the pitch to set position",
  });
  const pitch = new FakeElement("svg", document, {
    className: "w-full h-auto rounded-lg border border-slate-700 cursor-crosshair",
  });
  pitch.setAttribute("viewBox", "0 0 400 300");
  pitchWrapper.appendChild(pitch);
  fieldPosition.appendChild(pitchWrapper);
  modal.appendChild(fieldPosition);
  const footer = new FakeElement("DIV", document, { className: "flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t border-slate-700" });
  const saveButton = new FakeElement("BUTTON", document, {
    className: "inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed",
    textContent: "Save event",
    disabled: true,
  });
  saveButton.click = () => saved.push("save");
  footer.appendChild(saveButton);
  modal.appendChild(footer);
  document.root.appendChild(modal);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const timers = createFakeTimers();
  const harness = createHarness({ document, videos: [video], timers });

  harness.pointer("click", pitch);
  assert.equal(timers.pendingCount(), 1);
  timers.runAll();
  assert.deepEqual(saved, []);
  assert.equal(timers.pendingCount(), 1);

  saveButton.disabled = false;
  timers.runAll();
  assert.deepEqual(saved, ["save"]);
  assert.equal(timers.pendingCount(), 0);

  harness.pointer("click", footer);
  timers.runAll();
  assert.deepEqual(saved, ["save"]);
});

test("field position auto-save matches plural and numbered Save event labels", () => {
  const document = new FakeDocument();
  const saved = [];
  const modal = new FakeElement("DIV", document, { className: "modal" });
  const pitchWrapper = new FakeElement("DIV", document, {
    className: "w-full",
    textContent: "Click on the pitch to set position",
  });
  const pitch = new FakeElement("svg", document, {
    className: "w-full h-auto rounded-lg border border-slate-700 cursor-crosshair",
  });
  pitch.setAttribute("viewBox", "0 0 400 300");
  pitchWrapper.appendChild(pitch);
  modal.appendChild(pitchWrapper);
  const saveButton = new FakeElement("BUTTON", document, {
    className: "inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm rounded-md bg-emerald-600 text-white",
    textContent: "Save 2 events",
    disabled: true,
  });
  saveButton.click = () => saved.push("save");
  modal.appendChild(saveButton);
  document.root.appendChild(modal);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const timers = createFakeTimers();
  const harness = createHarness({ document, videos: [video], timers });

  harness.pointer("click", pitch);
  saveButton.disabled = false;
  timers.runAll();
  assert.deepEqual(saved, ["save"]);
});

test("clicking Duel automatically selects Ground and still allows Aerial", () => {
  const document = new FakeDocument();
  const modal = new FakeElement("DIV", document, {
    className: "dark w-[min(calc(100vw-24px),960px)] shrink-0 rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
  });
  const eventsGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2 sm:grid-cols-3" });
  const duel = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 border-primary bg-primary text-primary-foreground",
    textContent: "Duel",
    title: "Duel · ID duel",
  });
  duel.setAttribute("aria-pressed", "false");
  duel.click = () => duel.setAttribute("aria-pressed", "true");
  eventsGrid.appendChild(duel);
  modal.appendChild(eventsGrid);
  const duelTypeGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2" });
  const ground = new FakeElement("BUTTON", document, {
    className: "rounded-md border px-3 py-2 text-xs font-medium disabled:opacity-50 border-border bg-secondary text-secondary-foreground hover:bg-accent",
    textContent: "Ground",
  });
  ground.setAttribute("aria-pressed", "false");
  const aerial = new FakeElement("BUTTON", document, {
    className: "rounded-md border px-3 py-2 text-xs font-medium disabled:opacity-50 border-border bg-secondary text-secondary-foreground hover:bg-accent",
    textContent: "Aerial",
  });
  aerial.setAttribute("aria-pressed", "false");
  const clicked = [];
  ground.click = () => {
    clicked.push("ground");
    ground.setAttribute("aria-pressed", "true");
    aerial.setAttribute("aria-pressed", "false");
  };
  aerial.click = () => {
    clicked.push("aerial");
    aerial.setAttribute("aria-pressed", "true");
    ground.setAttribute("aria-pressed", "false");
  };
  duelTypeGrid.appendChild(ground);
  duelTypeGrid.appendChild(aerial);
  modal.appendChild(duelTypeGrid);
  document.root.appendChild(modal);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const timers = createFakeTimers();
  const harness = createHarness({ document, videos: [video], timers });

  harness.pointer("click", duel);
  duel.setAttribute("aria-pressed", "true");
  assert.equal(timers.pendingCount(), 1);
  timers.runAll();
  assert.deepEqual(clicked, ["ground"]);
  assert.equal(ground.getAttribute("aria-pressed"), "true");
  assert.equal(aerial.getAttribute("aria-pressed"), "false");

  aerial.click();
  assert.deepEqual(clicked, ["ground", "aerial"]);
  assert.equal(aerial.getAttribute("aria-pressed"), "true");
  assert.equal(ground.getAttribute("aria-pressed"), "false");

  harness.pointer("click", duel);
  duel.setAttribute("aria-pressed", "true");
  timers.runAll();
  assert.deepEqual(clicked, ["ground", "aerial", "ground"]);
  assert.equal(ground.getAttribute("aria-pressed"), "true");
  assert.equal(aerial.getAttribute("aria-pressed"), "false");

  harness.pointer("click", duel);
  duel.setAttribute("aria-pressed", "true");
  timers.runAll();
  assert.deepEqual(clicked, ["ground", "aerial", "ground"]);
});

test("clicking Aerial after Duel prevents the automatic Ground selection", () => {
  const document = new FakeDocument();
  const modal = new FakeElement("DIV", document, {
    className: "dark w-[min(calc(100vw-24px),960px)] shrink-0 rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
  });
  const eventsGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2 sm:grid-cols-3" });
  const duel = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 border-primary bg-primary text-primary-foreground",
    textContent: "Duel",
    title: "Duel · ID duel",
  });
  duel.setAttribute("aria-pressed", "false");
  duel.click = () => duel.setAttribute("aria-pressed", "true");
  eventsGrid.appendChild(duel);
  modal.appendChild(eventsGrid);
  const duelTypeGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2" });
  const ground = new FakeElement("BUTTON", document, {
    className: "rounded-md border px-3 py-2 text-xs font-medium disabled:opacity-50 border-border bg-secondary text-secondary-foreground hover:bg-accent",
    textContent: "Ground",
  });
  ground.setAttribute("aria-pressed", "false");
  const aerial = new FakeElement("BUTTON", document, {
    className: "rounded-md border px-3 py-2 text-xs font-medium disabled:opacity-50 border-border bg-secondary text-secondary-foreground hover:bg-accent",
    textContent: "Aerial",
  });
  aerial.setAttribute("aria-pressed", "false");
  const clicked = [];
  ground.click = () => {
    clicked.push("ground");
    ground.setAttribute("aria-pressed", "true");
    aerial.setAttribute("aria-pressed", "false");
  };
  aerial.click = () => {
    clicked.push("aerial");
    aerial.setAttribute("aria-pressed", "true");
    ground.setAttribute("aria-pressed", "false");
  };
  duelTypeGrid.appendChild(ground);
  duelTypeGrid.appendChild(aerial);
  modal.appendChild(duelTypeGrid);
  document.root.appendChild(modal);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const timers = createFakeTimers();
  const harness = createHarness({ document, videos: [video], timers });

  harness.pointer("click", duel);
  duel.setAttribute("aria-pressed", "true");
  harness.pointer("click", aerial);
  aerial.click();
  timers.runAll();
  assert.deepEqual(clicked, ["aerial"]);
  assert.equal(aerial.getAttribute("aria-pressed"), "true");
  assert.equal(ground.getAttribute("aria-pressed"), "false");

  clicked.length = 0;
  harness.pointer("click", duel);
  duel.setAttribute("aria-pressed", "false");
  timers.runAll();
  assert.deepEqual(clicked, []);
});

test("clicking Corner or Throw In automatically selects Passes", () => {
  const document = new FakeDocument();
  const modal = new FakeElement("DIV", document, {
    className: "dark w-[min(calc(100vw-24px),960px)] shrink-0 rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
  });
  const eventsGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2 sm:grid-cols-3" });
  const passes = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors",
    textContent: "Passes",
    title: "Passes · ID 9",
  });
  passes.setAttribute("aria-pressed", "false");
  eventsGrid.appendChild(passes);
  modal.appendChild(eventsGrid);
  const setPieceGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2 sm:grid-cols-3" });
  const corner = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors",
    textContent: "Corner",
    title: "Corner · ID corner",
  });
  corner.setAttribute("aria-pressed", "false");
  const throwIn = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors",
    textContent: "Throw In",
    title: "Throw In · ID throw-in",
  });
  throwIn.setAttribute("aria-pressed", "false");
  const clicked = [];
  passes.click = () => {
    clicked.push("passes");
    passes.setAttribute("aria-pressed", "true");
  };
  corner.click = () => corner.setAttribute("aria-pressed", "true");
  throwIn.click = () => throwIn.setAttribute("aria-pressed", "true");
  setPieceGrid.appendChild(corner);
  setPieceGrid.appendChild(throwIn);
  modal.appendChild(setPieceGrid);
  document.root.appendChild(modal);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const timers = createFakeTimers();
  const harness = createHarness({ document, videos: [video], timers });

  harness.pointer("click", corner);
  corner.setAttribute("aria-pressed", "true");
  assert.equal(timers.pendingCount(), 1);
  timers.runAll();
  assert.deepEqual(clicked, ["passes"]);
  assert.equal(passes.getAttribute("aria-pressed"), "true");

  harness.pointer("click", throwIn);
  throwIn.setAttribute("aria-pressed", "true");
  timers.runAll();
  assert.deepEqual(clicked, ["passes"]);

  passes.setAttribute("aria-pressed", "false");
  harness.pointer("click", throwIn);
  throwIn.setAttribute("aria-pressed", "true");
  timers.runAll();
  assert.deepEqual(clicked, ["passes", "passes"]);
  assert.equal(passes.getAttribute("aria-pressed"), "true");
});

test("clicking Passes after Corner prevents the automatic Passes selection", () => {
  const document = new FakeDocument();
  const modal = new FakeElement("DIV", document, {
    className: "dark w-[min(calc(100vw-24px),960px)] shrink-0 rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
  });
  const eventsGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2 sm:grid-cols-3" });
  const passes = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors",
    textContent: "Passes",
    title: "Passes · ID 9",
  });
  passes.setAttribute("aria-pressed", "false");
  eventsGrid.appendChild(passes);
  modal.appendChild(eventsGrid);
  const setPieceGrid = new FakeElement("DIV", document, { className: "grid grid-cols-2 gap-2 sm:grid-cols-3" });
  const corner = new FakeElement("BUTTON", document, {
    className: "min-h-10 rounded-lg border px-2 py-2 text-xs font-medium leading-snug transition-colors",
    textContent: "Corner",
    title: "Corner · ID corner",
  });
  corner.setAttribute("aria-pressed", "false");
  corner.click = () => corner.setAttribute("aria-pressed", "true");
  setPieceGrid.appendChild(corner);
  modal.appendChild(setPieceGrid);
  document.root.appendChild(modal);
  const clicked = [];
  passes.click = () => {
    clicked.push("passes");
    passes.setAttribute("aria-pressed", "true");
  };
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const timers = createFakeTimers();
  const harness = createHarness({ document, videos: [video], timers });

  harness.pointer("click", corner);
  corner.setAttribute("aria-pressed", "true");
  harness.pointer("click", passes);
  passes.click();
  timers.runAll();
  assert.deepEqual(clicked, ["passes"]);
  assert.equal(passes.getAttribute("aria-pressed"), "true");
});

test("arrow navigation ignores buttons inside the event modal", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["00:10", "00:20", "00:30"];
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);

  const modal = new FakeElement("DIV", document, {
    className: "dark w-[min(calc(100vw-24px),960px)] shrink-0 rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
  });
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", "New event");
  const pitchWrapper = new FakeElement("DIV", document, {
    className: "w-full",
    textContent: "Click on the pitch to set position",
  });
  const pitch = new FakeElement("svg", document, {
    className: "w-full h-auto rounded-lg border border-slate-700 cursor-crosshair",
  });
  pitch.setAttribute("viewBox", "0 0 400 300");
  pitchWrapper.appendChild(pitch);
  modal.appendChild(pitchWrapper);
  const duel = new FakeElement("BUTTON", document, { textContent: "Duel", title: "Duel · ID duel" });
  duel.setAttribute("aria-pressed", "false");
  duel.click = () => clicked.push("duel");
  modal.appendChild(duel);
  const passes = new FakeElement("BUTTON", document, { textContent: "Passes", title: "Passes · ID 9" });
  passes.setAttribute("aria-pressed", "false");
  passes.click = () => clicked.push("passes");
  modal.appendChild(passes);
  document.root.appendChild(modal);

  const harness = createHarness({ document, videos: [video] });
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3"]);
  assert.equal(video.currentTime, 30);
});

test("Arrow keys navigate to the nearest previous and next events relative to the current timestamp", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "event-list" });
  const clicked = [];
  for (const [label, time] of [["Intro", "00:10"], ["Middle", "00:20"], ["End", "00:30"]]) {
    const button = new FakeElement("BUTTON", document, { className: "event-play", textContent: `${label} ${time}` });
    button.click = () => clicked.push(label);
    panel.appendChild(button);
  }
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 25, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["Middle"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["Middle", "End"]);
  assert.equal(video.paused, false);
  assert.equal(video.pauseCalls, 0);
});

test("Arrow keys navigate from the video timestamp after seeking away from the last selected event", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["00:10", "00:20", "00:30", "00:40"];
  const video = makeVideo(document, { currentTime: 25, duration: 60, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    if (index === 1) outer.setAttribute("data-current", "true");
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3"]);
  assert.equal(video.currentTime, 30);

  video.currentTime = 5;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-1"]);
  assert.equal(video.currentTime, 10);

  video.currentTime = 35;
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-1", "row-3"]);
  assert.equal(video.currentTime, 30);

  video.currentTime = 34;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-1", "row-3", "row-4"]);
  assert.equal(video.currentTime, 40);

  video.currentTime = 5;
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-1", "row-3", "row-4"]);
});

test("ArrowLeft skips the current row when the video time is slightly past its timestamp", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["00:10", "00:20", "00:30", "00:40"];
  const video = makeVideo(document, { currentTime: 15, duration: 60, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2"]);
  assert.equal(video.currentTime, 20);

  video.currentTime = 20.8;
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-2", "row-1"]);
  assert.equal(video.currentTime, 10);

  video.currentTime = 20.8;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2", "row-1", "row-3"]);
  assert.equal(video.currentTime, 30);
});

test("Arrow keys step to the previous and next events when paused exactly on an event timestamp", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["00:10", "00:20", "00:30", "00:40"];
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-1"]);
  assert.equal(video.currentTime, 10);

  video.currentTime = 20;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-1", "row-3"]);
  assert.equal(video.currentTime, 30);
});

test("Arrow keys read event timestamps from data attributes and active state from aria-current", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("SECTION", document);
  panel.setAttribute("aria-label", "Event timeline");
  const clicked = [];
  const makeEventButton = (label, time, active = false) => {
    const button = new FakeElement("BUTTON", document, { textContent: label });
    button.setAttribute("data-time", time);
    if (active) button.setAttribute("aria-current", "true");
    button.click = () => {
      clicked.push(label);
      video.currentTime = Number(time);
    };
    panel.appendChild(button);
    return button;
  };
  makeEventButton("First", "15");
  makeEventButton("Second", "45", true);
  makeEventButton("Third", "90");
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 45, duration: 120, paused: true });
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["Third"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["Third", "Second"]);
});

test("Arrow keys stay on the event panel at its boundaries instead of stepping frames", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "events-panel" });
  const clicked = [];
  const first = new FakeElement("BUTTON", document, { className: "event-play active", textContent: "Event 1 00:10" });
  first.click = () => clicked.push("Event 1");
  const second = new FakeElement("BUTTON", document, { className: "event-play", textContent: "Event 2 00:20" });
  second.click = () => clicked.push("Event 2");
  panel.appendChild(first);
  panel.appendChild(second);
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  const leftEvent = harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(leftEvent.defaultPrevented, true);
  assert.deepEqual(clicked, []);
  assert.equal(video.currentTime, 10);
  assert.equal(video.pauseCalls, 0);
});

test("Arrow keys ignore navigation buttons outside the event panel and include plain event buttons inside it", () => {
  const document = new FakeDocument();
  const clicked = [];
  const navLink = new FakeElement("A", document, { textContent: "Events" });
  navLink.click = () => clicked.push("nav");
  document.root.appendChild(navLink);
  const panel = new FakeElement("DIV", document, { className: "events-panel" });
  const makeEventButton = (label, active = false) => {
    const button = new FakeElement("BUTTON", document, { className: active ? "active" : "", textContent: label });
    button.click = () => clicked.push(label);
    panel.appendChild(button);
    return button;
  };
  makeEventButton("Intro");
  makeEventButton("Middle", true);
  makeEventButton("Outro");
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["Outro"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["Outro", "Middle"]);
});

test("Arrow keys click the play button next to Edit in each event row", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "rows" });
  const clicked = [];
  for (let index = 0; index < 3; index += 1) {
    const row = new FakeElement("DIV", document, {
      className: "event-row",
      textContent: `Event ${index + 1} 00:${10 + index * 10}`,
    });
    const leftPlay = new FakeElement("BUTTON", document, {
      className: index === 1 ? "play active" : "play",
      textContent: "▶",
    });
    leftPlay.click = () => clicked.push(`left-${index + 1}`);
    const content = new FakeElement("SPAN", document, { textContent: `Event ${index + 1} 00:${10 + index * 10}` });
    const actions = new FakeElement("DIV", document, { className: "actions" });
    const rightPlay = new FakeElement("BUTTON", document, { className: "action-btn", textContent: "" });
    rightPlay.click = () => {
      clicked.push(`right-${index + 1}`);
      video.currentTime = 10 + index * 10;
    };
    const edit = new FakeElement("BUTTON", document, { className: "edit", textContent: "Edit" });
    edit.click = () => clicked.push(`edit-${index + 1}`);
    const remove = new FakeElement("BUTTON", document, { className: "delete", textContent: "Delete" });
    remove.click = () => clicked.push(`delete-${index + 1}`);
    actions.appendChild(rightPlay);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(leftPlay);
    row.appendChild(content);
    row.appendChild(actions);
    panel.appendChild(row);
  }
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["right-3"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["right-3", "right-2"]);
  assert.equal(video.currentTime, 20);
  assert.equal(video.pauseCalls, 0);
});

test("Arrow keys use event row timestamps when no active marker is present", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "rows" });
  const clicked = [];
  const times = ["12:12", "12:36", "12:42"];
  for (let index = 0; index < times.length; index += 1) {
    const row = new FakeElement("DIV", document, {
      className: "event-row",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const content = new FakeElement("SPAN", document, { textContent: `Event ${index + 1} ${times[index]}` });
    const actions = new FakeElement("DIV", document, { className: "actions" });
    const play = new FakeElement("BUTTON", document, { className: "play", textContent: "▶" });
    play.click = () => {
      clicked.push(`play-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { className: "edit", textContent: "Edit" });
    const remove = new FakeElement("BUTTON", document, { className: "delete", textContent: "Delete" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(content);
    row.appendChild(actions);
    panel.appendChild(row);
  }
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 3600, paused: true });
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["play-3"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["play-3", "play-2"]);
});

test("Arrow keys handle the site's data-current rows, Jump to frame buttons, and edit-mode first row", () => {
  const document = new FakeDocument();
  const tray = new FakeElement("DIV", document, {
    className: "fixed left-0 right-0 bottom-0 z-40 bg-[#121212]",
    textContent: `Events (164) ${"x".repeat(600)} 12:12 12:36 12:42`,
  });
  const header = new FakeElement("DIV", document, { className: "flex items-center justify-between px-4 pb-2" });
  const clicked = [];
  const popOut = new FakeElement("BUTTON", document, { title: "Pop out event tray", className: "p-1 rounded" });
  popOut.setAttribute("aria-label", "Open event tray in a popup window");
  popOut.click = () => clicked.push("pop-out");
  const follow = new FakeElement("BUTTON", document, { textContent: "Follow video" });
  follow.setAttribute("aria-pressed", "true");
  follow.click = () => clicked.push("follow");
  const tag = new FakeElement("BUTTON", document, { textContent: "Tag off-camera event", title: "Tag at the current video time without drawing a box" });
  tag.click = () => clicked.push("tag");
  header.appendChild(popOut);
  header.appendChild(follow);
  header.appendChild(tag);
  tray.appendChild(header);
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const times = ["12:12", "12:36", "12:42"];
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    if (index === 1) outer.setAttribute("data-current", "true");
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const leftIcon = new FakeElement("DIV", document, { className: "w-8 h-8 rounded-md border" });
    const content = new FakeElement("DIV", document, { className: "min-w-0 flex-1" });
    const label = new FakeElement("SPAN", document, { textContent: `Event ${index + 1}` });
    const time = new FakeElement("SPAN", document, { textContent: times[index] });
    content.appendChild(label);
    content.appendChild(time);
    row.appendChild(leftIcon);
    row.appendChild(content);

    if (index === 0) {
      const adjust = new FakeElement("BUTTON", document, { title: "Adjust period timestamp", className: "flex h-7 w-7" });
      adjust.setAttribute("aria-label", "Adjust First Half Start");
      adjust.click = () => clicked.push("row-1-adjust");
      const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "flex h-7 w-7" });
      play.setAttribute("aria-label", "Jump to First Half Start");
      play.click = () => {
        clicked.push("row-1-play");
        video.currentTime = 12 * 60 + 12;
      };
      const save = new FakeElement("BUTTON", document, { textContent: "Save" });
      save.click = () => clicked.push("row-1-save");
      const cancel = new FakeElement("BUTTON", document, { textContent: "Cancel" });
      cancel.click = () => clicked.push("row-1-cancel");
      row.appendChild(adjust);
      row.appendChild(play);
      row.appendChild(save);
      row.appendChild(cancel);
    } else {
      const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
      const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
      play.click = () => {
        clicked.push(`row-${index + 1}-play`);
        const [minutes, seconds] = times[index].split(":").map(Number);
        video.currentTime = minutes * 60 + seconds;
      };
      const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
      edit.click = () => clicked.push(`row-${index + 1}-edit`);
      const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
      remove.click = () => clicked.push(`row-${index + 1}-delete`);
      actions.appendChild(play);
      actions.appendChild(edit);
      actions.appendChild(remove);
      row.appendChild(actions);
    }
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => clicked.push("load-more");
  tray.appendChild(panel);
  tray.appendChild(loadMore);
  document.root.appendChild(tray);
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 7858, paused: true });
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-1-play"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-1-play", "row-2-play"]);
  assert.equal(video.currentTime, 12 * 60 + 36);
  assert.equal(video.pauseCalls, 0);
  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.candidateCount, 3);
  assert.equal(debug.activeIndex, 1);
  assert.equal(debug.candidates.filter((candidate) => candidate.active).length, 1);
  assert.equal(debug.lastNavigation.clicked.title, "Jump to frame");
  assert.equal(debug.lastNavigation.targetIndex, 1);
});

test("Arrow keys move through every duplicate timestamp row without getting stuck", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["12:12", "12:36", "12:36", "12:42"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36.484, duration: 7858, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-4"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-4"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3", "row-2"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3", "row-2", "row-1"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3", "row-2", "row-1"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3", "row-2", "row-1", "row-2"]);
});

test("Arrow keys learn the actual jump time when the site timestamp differs from the row text", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const rows = [
    { text: "First Half Start0:09", ariaLabel: "Jump to First Half Start", jump: 9 },
    { text: "Interceptions(2) #20:21", jump: 21.605 },
    { text: "Passes(2) #20:21", jump: 21.605 },
    { text: "Duelground(5) #50:25", jump: 25.726 },
  ];
  const video = makeVideo(document, { currentTime: 21.605, duration: 6014.32, paused: true });
  rows.forEach((entry, index) => {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: entry.text,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: entry.text,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    if (entry.ariaLabel) play.setAttribute("aria-label", entry.ariaLabel);
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      video.currentTime = entry.jump;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  });
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2"]);
  assert.equal(video.currentTime, 21.605);
  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.candidates[1].timestamp, 21.605);
  assert.equal(debug.candidates[1].displayTimestamp, 1221);
  assert.equal(debug.activeIndex, 1);
  const stack = document.root.children.find((child) => child.className === "cvc-action-stack");
  assert.ok(stack);
  const nextDescription = stack.children[2].children[0].textContent;
  assert.match(nextDescription, /Passes/);

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2", "row-3"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2", "row-3", "row-4"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-2", "row-3", "row-4", "row-3"]);
});

test("event candidates ignore utility buttons near the period label edit button", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "events-panel flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const header = new FakeElement("DIV", document, { className: "flex items-center gap-2" });
  const follow = new FakeElement("BUTTON", document, { textContent: "Follow video", className: "rounded border px-2 py-1" });
  follow.click = () => clicked.push("follow");
  const popout = new FakeElement("BUTTON", document, { textContent: "Pop out event tray", className: "rounded p-1" });
  popout.click = () => clicked.push("popout");
  const headerEdit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
  const headerDelete = new FakeElement("BUTTON", document, { title: "Delete period label", className: "w-7 h-7 rounded border" });
  header.appendChild(follow);
  header.appendChild(popout);
  header.appendChild(headerEdit);
  header.appendChild(headerDelete);
  panel.appendChild(header);

  const outer = new FakeElement("DIV", document, {
    className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
    textContent: "First Half Start0:09",
  });
  outer.setAttribute("data-event-index", "0");
  const row = new FakeElement("DIV", document, {
    className: "flex items-center gap-3 border-b px-4 py-3",
    textContent: "First Half Start0:09",
  });
  const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
  const jump = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "flex h-7 w-7 shrink-0 items-center justify-center rounded border" });
  jump.setAttribute("aria-label", "Jump to First Half Start");
  jump.click = () => {
    clicked.push("period");
    video.currentTime = 9;
  };
  const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
  const remove = new FakeElement("BUTTON", document, { title: "Delete period label", className: "w-7 h-7 rounded border" });
  actions.appendChild(jump);
  actions.appendChild(edit);
  actions.appendChild(remove);
  row.appendChild(actions);
  outer.appendChild(row);
  panel.appendChild(outer);
  document.root.appendChild(panel);
  const video = makeVideo(document, { currentTime: 0, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });

  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.candidateCount, 1);
  assert.equal(debug.candidates[0].element.ariaLabel, "Jump to First Half Start");
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["period"]);
});

test("Arrow keys keep moving right past a stale data-current row with duplicate timestamps", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["12:12", "12:36", "12:36", "12:42", "12:44"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 35.9, duration: 7858, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    if (index === 1) outer.setAttribute("data-current", "true");
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  harness.press("ArrowRight", "ArrowRight");
  harness.press("ArrowRight", "ArrowRight");
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2", "row-3", "row-4", "row-5"]);
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-2", "row-3", "row-4", "row-5", "row-4"]);
});

test("Arrow keys navigate duplicate timestamps when the video time is slightly behind the frame time", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["13:26", "13:27", "13:27", "13:28"];
  const video = makeVideo(document, { currentTime: 13 * 60 + 27.691, duration: 7858, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-1"]);
  assert.equal(video.currentTime, 13 * 60 + 26);

  video.currentTime = 13 * 60 + 27;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-1", "row-3"]);
  assert.equal(video.currentTime, 13 * 60 + 27);

  video.currentTime = 13 * 60 + 27.691;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-1", "row-3", "row-4"]);
  assert.equal(video.currentTime, 13 * 60 + 28);
});

test("ArrowRight loads more events and includes duplicate timestamps at the boundary", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["13:26", "13:27"];
  const video = makeVideo(document, { currentTime: 13 * 60 + 27, duration: 7858, paused: true });
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    times.push("13:27", "13:28");
    appendRow(2);
    appendRow(3);
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.equal(loadMoreClicks, 1);
  assert.deepEqual(clicked, ["row-3"]);
  assert.equal(video.currentTime, 13 * 60 + 27);

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-4"]);
  assert.equal(video.currentTime, 13 * 60 + 28);

  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3"]);
  assert.equal(video.currentTime, 13 * 60 + 27);
});

test("ArrowRight clicks Load more events at the end and jumps to the first newly loaded event", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const rows = [];
  const times = ["12:12", "12:36", "12:42"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 7858, paused: true });
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
    rows.push(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    times.push("12:44", "12:46");
    appendRow(3);
    appendRow(4);
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.equal(loadMoreClicks, 1);
  assert.deepEqual(clicked, ["row-3", "row-4"]);
  assert.equal(video.currentTime, 12 * 60 + 44);
  assert.equal(rows[3].className.includes("cvc-row-focus"), true);
  assert.equal(rows[2].className.includes("cvc-row-focus"), false);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-5"]);
});

test("ArrowRight waits for asynchronously loaded events after clicking Load more events", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["12:12", "12:36", "12:42"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 7858, paused: true });
  const timers = createFakeTimers();
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    timers.setTimeout(() => {
      times.push("12:44", "12:46");
      appendRow(3);
      appendRow(4);
    }, 50);
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video], timers });

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-3"]);
  harness.press("ArrowRight", "ArrowRight");
  assert.equal(loadMoreClicks, 1);
  assert.deepEqual(clicked, ["row-3"]);
  const pendingDebug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(pendingDebug.loadMore.status, "clicked");
  assert.equal(pendingDebug.pendingLoadMore.previousCount, 3);
  timers.runAll();
  assert.deepEqual(clicked, ["row-3", "row-4"]);
  assert.equal(video.currentTime, 12 * 60 + 44);
  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.loadMore.status, "completed");
  assert.equal(debug.pendingLoadMore, null);
  assert.equal(debug.lastNavigation.loadedMore, true);
  assert.equal(debug.lastNavigation.targetIndex, 3);
});

test("ArrowRight keeps loading more events until the dragged timestamp is covered", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["13:26", "13:27"];
  const video = makeVideo(document, { currentTime: 13 * 60 + 51.737, duration: 7858, paused: true });
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    if (loadMoreClicks === 1) {
      times.push("13:27", "13:28", "13:51");
      appendRow(2);
      appendRow(3);
      appendRow(4);
    } else if (loadMoreClicks === 2) {
      times.push("13:51", "13:59");
      appendRow(5);
      appendRow(6);
    }
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.equal(loadMoreClicks, 2);
  assert.deepEqual(clicked, ["row-6"]);
  assert.equal(video.currentTime, 13 * 60 + 51);
  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.loadMore.status, "completed");
  assert.equal(debug.lastNavigation.targetIndex, 5);

  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-6", "row-7"]);
  assert.equal(video.currentTime, 13 * 60 + 59);
});

test("ArrowRight stops without jumping to the anchor when no event exists after the current timestamp", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["13:26", "13:27"];
  const video = makeVideo(document, { currentTime: 13 * 60 + 51.737, duration: 7858, paused: true });
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    times.push("13:27", "13:28", "13:51");
    appendRow(2);
    appendRow(3);
    appendRow(4);
    loadMore.hidden = true;
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowRight", "ArrowRight");
  assert.equal(loadMoreClicks, 1);
  assert.deepEqual(clicked, []);
  assert.equal(video.currentTime, 13 * 60 + 51.737);
  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.loadMore.status, "completed");
  assert.equal(debug.lastNavigation.targetIndex, -1);
  assert.equal(debug.lastNavigation.clicked, null);
});

test("ArrowLeft loads more events before navigating to the previous event relative to the current timestamp", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["00:10", "00:20"];
  const video = makeVideo(document, { currentTime: 50.5, duration: 60, paused: true });
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    if (loadMoreClicks === 1) {
      times.push("00:20", "00:30");
      appendRow(2);
      appendRow(3);
    } else if (loadMoreClicks === 2) {
      times.push("00:40", "00:50");
      appendRow(4);
      appendRow(5);
    }
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video] });

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(loadMoreClicks, 2);
  assert.deepEqual(clicked, ["row-5"]);
  assert.equal(video.currentTime, 40);
  const debug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(debug.loadMore.status, "completed");
  assert.equal(debug.lastNavigation.direction, -1);
  assert.equal(debug.lastNavigation.targetIndex, 4);
});

test("Seeking past loaded events preloads more events without clicking a row", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["00:10", "00:20"];
  const video = makeVideo(document, { currentTime: 50.5, duration: 60, paused: true });
  function appendRow(index) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  for (let index = 0; index < times.length; index += 1) appendRow(index);
  let loadMoreClicks = 0;
  const loadMore = new FakeElement("BUTTON", document, { textContent: "Load more events" });
  loadMore.click = () => {
    loadMoreClicks += 1;
    if (loadMoreClicks === 1) {
      times.push("00:20", "00:30");
      appendRow(2);
      appendRow(3);
    } else if (loadMoreClicks === 2) {
      times.push("00:40", "00:50");
      appendRow(4);
      appendRow(5);
    }
  };
  document.root.appendChild(panel);
  document.root.appendChild(loadMore);
  const harness = createHarness({ document, videos: [video] });

  harness.mediaEvent("seeking", video);
  assert.equal(loadMoreClicks, 2);
  assert.deepEqual(clicked, []);
  assert.equal(video.currentTime, 50.5);
  const preloadDebug = harness.sandbox.CustomVideoControlsApp.getEventNavigationDebug();
  assert.equal(preloadDebug.loadMore.status, "completed");
  assert.equal(preloadDebug.pendingLoadMore, null);

  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-5"]);
  assert.equal(video.currentTime, 40);
});

test("highlights the active event row and moves the highlight with navigation", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const times = ["12:12", "12:36", "12:42"];
  const rows = [];
  const playButtons = [];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 7858, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
    rows.push(outer);
    playButtons.push(play);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  assert.equal(rows[1].className.includes("cvc-row-focus"), true);
  assert.equal(rows[0].className.includes("cvc-row-focus"), false);
  assert.equal(rows[2].className.includes("cvc-row-focus"), false);

  harness.press("ArrowRight", "ArrowRight");
  assert.equal(rows[2].className.includes("cvc-row-focus"), true);
  assert.equal(rows[1].className.includes("cvc-row-focus"), false);

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(rows[1].className.includes("cvc-row-focus"), true);
  assert.equal(rows[2].className.includes("cvc-row-focus"), false);

  playButtons[0].click();
  harness.pointer("click", playButtons[0]);
  assert.equal(rows[0].className.includes("cvc-row-focus"), true);
  assert.equal(rows[1].className.includes("cvc-row-focus"), false);
});

test("shows previous, present, and next action tags in a minimal top-left stack", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const times = ["12:12", "12:36", "12:42"];
  const descriptions = ["First Half Start", "Throw In (12) #12", "Passes (12) #12"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 7858, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
    });
    const content = new FakeElement("DIV", document, {
      className: "min-w-0 flex-1 flex items-center gap-2 flex-wrap",
    });
    const title = new FakeElement("SPAN", document, { className: "text-sm font-medium", textContent: descriptions[index] });
    const timestamp = new FakeElement("SPAN", document, {
      className: "px-2 py-0.5 rounded text-[11px] font-bold",
      textContent: times[index],
    });
    content.appendChild(title);
    content.appendChild(timestamp);
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(content);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  const stack = document.root.children.find((child) => child.className.includes("cvc-action-stack"));
  assert.ok(stack);
  assert.equal(stack.hidden, false);
  const prev = stack.children[0];
  const present = stack.children[1];
  const next = stack.children[2];
  const description = (item) => item.children[0].textContent;
  const timestamp = (item) => item.children[1].textContent;
  assert.equal(description(prev), "First Half Start");
  assert.equal(timestamp(prev), "12:12");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(timestamp(present), "12:36");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(timestamp(next), "12:42");
  assert.equal(present.className.includes("is-highlighted"), true);
  assert.equal(prev.className.includes("is-highlighted"), false);
  assert.equal(next.className.includes("is-highlighted"), false);
  assert.equal(prev.style.getPropertyValue("filter"), "blur(0.70px)");
  assert.equal(next.style.getPropertyValue("filter"), "blur(0.70px)");
  assert.equal(present.style.getPropertyValue("filter"), "blur(0.00px)");
  assert.equal(prev.style.getPropertyValue("opacity"), "0.550");
  assert.equal(next.style.getPropertyValue("opacity"), "0.550");
  assert.equal(present.style.getPropertyValue("opacity"), "1.000");

  video.currentTime = 12 * 60 + 37.5;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(present.className.includes("is-highlighted"), false);

  video.currentTime = 12 * 60 + 41.25;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(next.style.getPropertyValue("transform"), "translateY(0.00px) scale(1.000)");
  assert.equal(next.style.getPropertyValue("opacity"), "0.550");
  assert.equal(next.style.getPropertyValue("filter"), "blur(0.70px)");

  video.currentTime = 12 * 60 + 42;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "Passes (12) #12");
  assert.equal(timestamp(present), "12:42");
  assert.equal(present.className.includes("is-highlighted"), true);
  assert.equal(description(next), "");

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(description(prev), "First Half Start");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(present.className.includes("is-highlighted"), true);

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(description(prev), "");
  assert.equal(description(present), "First Half Start");
  assert.equal(timestamp(present), "12:12");
  assert.equal(description(next), "Throw In (12) #12");
  assert.equal(present.className.includes("is-highlighted"), true);

  harness.sandbox.CustomVideoControlsApp.setEnabled(false);
  assert.equal(stack.hidden, true);
  harness.sandbox.CustomVideoControlsApp.setEnabled(true);
  assert.equal(stack.hidden, false);
});

test("moves an upcoming action tag from Next to Present when it occurs, then to Previous", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const times = ["12:12", "12:36", "12:42"];
  const descriptions = ["First Half Start", "Throw In (12) #12", "Passes (12) #12"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36, duration: 7858, paused: false });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
    });
    const content = new FakeElement("DIV", document, {
      className: "min-w-0 flex-1 flex items-center gap-2 flex-wrap",
    });
    const title = new FakeElement("SPAN", document, { className: "text-sm font-medium", textContent: descriptions[index] });
    const timestamp = new FakeElement("SPAN", document, {
      className: "px-2 py-0.5 rounded text-[11px] font-bold",
      textContent: times[index],
    });
    content.appendChild(title);
    content.appendChild(timestamp);
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(content);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  const stack = document.root.children.find((child) => child.className.includes("cvc-action-stack"));
  assert.ok(stack);
  const prev = stack.children[0];
  const present = stack.children[1];
  const next = stack.children[2];
  const description = (item) => item.children[0].textContent;
  const transform = (item) => item.style.getPropertyValue("transform");
  const opacity = (item) => item.style.getPropertyValue("opacity");
  const filter = (item) => item.style.getPropertyValue("filter");

  assert.equal(description(prev), "First Half Start");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(description(next), "");
  assert.equal(present.className.includes("is-highlighted"), true);
  assert.equal(transform(present), "translateY(32.00px) scale(1.000)");
  assert.equal(opacity(present), "0.550");
  assert.equal(filter(present), "blur(0.70px)");

  video.currentTime = 12 * 60 + 36.175;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(description(next), "");
  assert.equal(transform(present), "translateY(16.00px) scale(1.000)");
  assert.equal(opacity(present), "0.775");
  assert.equal(filter(present), "blur(0.35px)");

  video.currentTime = 12 * 60 + 36.35;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(transform(present), "translateY(0.00px) scale(1.030)");
  assert.equal(opacity(present), "1.000");
  assert.equal(filter(present), "blur(0.00px)");
  assert.equal(transform(next), "translateY(0.00px) scale(1.000)");
  assert.equal(opacity(next), "0.550");
  assert.equal(filter(next), "blur(0.70px)");

  video.currentTime = 12 * 60 + 37;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "First Half Start");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(present.className.includes("is-highlighted"), false);
  assert.equal(transform(prev), "translateY(0.00px) scale(1.000)");
  assert.equal(opacity(prev), "0.550");
  assert.equal(transform(present), "translateY(0.00px) scale(1.000)");
  assert.equal(opacity(present), "0.850");
  assert.equal(filter(present), "blur(0.00px)");

  video.currentTime = 12 * 60 + 37.175;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "First Half Start");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(transform(prev), "translateY(-16.00px) scale(1.000)");
  assert.equal(opacity(prev), "0.275");
  assert.equal(filter(prev), "blur(1.00px)");
  assert.equal(transform(present), "translateY(-16.00px) scale(1.000)");
  assert.equal(opacity(present), "0.700");
  assert.equal(filter(present), "blur(0.35px)");

  video.currentTime = 12 * 60 + 37.35;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(transform(prev), "translateY(0.00px) scale(1.000)");
  assert.equal(opacity(prev), "0.550");
  assert.equal(filter(prev), "blur(0.70px)");
  assert.equal(transform(next), "translateY(0.00px) scale(1.000)");
  assert.equal(opacity(next), "0.550");

  video.currentTime = 12 * 60 + 42;
  harness.mediaEvent("timeupdate", video);
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "Passes (12) #12");
  assert.equal(description(next), "");
  assert.equal(present.className.includes("is-highlighted"), true);
  assert.equal(transform(present), "translateY(32.00px) scale(1.000)");
  assert.equal(opacity(present), "0.550");
  assert.equal(filter(present), "blur(0.70px)");
});

test("shows and navigates every action tag sharing the same timestamp", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["12:12", "12:36", "12:36", "12:42"];
  const descriptions = ["First Half Start", "Throw In (12) #12", "Passes (12) #12", "Corner"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 36.484, duration: 7858, paused: true });
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
    });
    const content = new FakeElement("DIV", document, {
      className: "min-w-0 flex-1 flex items-center gap-2 flex-wrap",
    });
    const title = new FakeElement("SPAN", document, { className: "text-sm font-medium", textContent: descriptions[index] });
    const timestamp = new FakeElement("SPAN", document, {
      className: "px-2 py-0.5 rounded text-[11px] font-bold",
      textContent: times[index],
    });
    content.appendChild(title);
    content.appendChild(timestamp);
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}`);
      const [minutes, seconds] = times[index].split(":").map(Number);
      video.currentTime = minutes * 60 + seconds;
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(content);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  const stack = document.root.children.find((child) => child.className.includes("cvc-action-stack"));
  assert.ok(stack);
  const prev = stack.children[0];
  const present = stack.children[1];
  const next = stack.children[2];
  const description = (item) => item.children[0].textContent;
  const timestamp = (item) => item.children[1].textContent;
  assert.equal(description(prev), "First Half Start");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(timestamp(present), "12:36");
  assert.equal(description(next), "Passes (12) #12");
  assert.equal(present.className.includes("is-highlighted"), true);

  harness.press("ArrowRight", "ArrowRight");
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "Passes (12) #12");
  assert.equal(timestamp(present), "12:36");
  assert.equal(description(next), "Corner");
  assert.equal(present.className.includes("is-highlighted"), true);

  harness.press("ArrowRight", "ArrowRight");
  assert.equal(description(prev), "Passes (12) #12");
  assert.equal(description(present), "Corner");
  assert.equal(timestamp(present), "12:42");
  assert.equal(description(next), "");
  assert.equal(present.className.includes("is-highlighted"), true);

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(description(prev), "Throw In (12) #12");
  assert.equal(description(present), "Passes (12) #12");
  assert.equal(timestamp(present), "12:36");
  assert.equal(description(next), "Corner");

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(description(prev), "First Half Start");
  assert.equal(description(present), "Throw In (12) #12");
  assert.equal(timestamp(present), "12:36");
  assert.equal(description(next), "Passes (12) #12");

  harness.press("ArrowLeft", "ArrowLeft");
  assert.equal(description(prev), "");
  assert.equal(description(present), "First Half Start");
  assert.equal(timestamp(present), "12:12");
  assert.equal(description(next), "Throw In (12) #12");
  assert.deepEqual(clicked, ["row-3", "row-4", "row-3", "row-2", "row-1"]);
});

test("Arrow keys keep navigating when the clicked row re-renders and the seek is async", () => {
  const document = new FakeDocument();
  const panel = new FakeElement("DIV", document, { className: "flex-1 overflow-y-auto min-h-0" });
  const clicked = [];
  const times = ["12:30", "12:36", "12:42", "12:44"];
  const video = makeVideo(document, { currentTime: 12 * 60 + 35.9, duration: 7858, paused: true });
  let rowTwoActions = null;
  let rowTwoButton = null;
  for (let index = 0; index < times.length; index += 1) {
    const outer = new FakeElement("DIV", document, {
      className: "data-[current=true]:bg-white/10 data-[current=true]:shadow-[inset_3px_0_0_currentColor] text-white",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    outer.setAttribute("data-event-index", String(index));
    const row = new FakeElement("DIV", document, {
      className: "flex items-center gap-3 border-b px-4 py-3",
      textContent: `Event ${index + 1} ${times[index]}`,
    });
    const actions = new FakeElement("DIV", document, { className: "flex items-center gap-1.5 shrink-0" });
    const play = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
    play.click = () => {
      clicked.push(`row-${index + 1}-old`);
      if (index === 1 && rowTwoActions) {
        const replacement = new FakeElement("BUTTON", document, { title: "Jump to frame", className: "w-7 h-7 rounded border" });
        replacement.click = () => clicked.push("row-2-new");
        replacement.parentElement = rowTwoActions;
        replacement.setOwnerDocument(document);
        replacement.setConnected(true);
        rowTwoActions.children[0] = replacement;
        rowTwoButton = replacement;
      }
    };
    const edit = new FakeElement("BUTTON", document, { title: "Edit event", className: "w-7 h-7 rounded border" });
    const remove = new FakeElement("BUTTON", document, { title: "Delete", className: "w-7 h-7 rounded border" });
    actions.appendChild(play);
    actions.appendChild(edit);
    actions.appendChild(remove);
    row.appendChild(actions);
    outer.appendChild(row);
    panel.appendChild(outer);
    if (index === 1) {
      rowTwoActions = actions;
      rowTwoButton = play;
    }
  }
  document.root.appendChild(panel);
  const harness = createHarness({ document, videos: [video] });

  const oldRowTwoButton = rowTwoButton;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2-old"]);
  assert.notEqual(rowTwoActions.children[0], oldRowTwoButton);
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2-old", "row-2-new"]);
  video.currentTime = 12 * 60 + 36;
  harness.press("ArrowRight", "ArrowRight");
  assert.deepEqual(clicked, ["row-2-old", "row-2-new", "row-3-old"]);
  video.currentTime = 12 * 60 + 42;
  harness.press("ArrowLeft", "ArrowLeft");
  assert.deepEqual(clicked, ["row-2-old", "row-2-new", "row-3-old", "row-2-new"]);
});

test("P toggles grab mode and restores the video cursor and position", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  const enableEvent = harness.press("KeyP", "p");
  assert.equal(enableEvent.defaultPrevented, true);
  assert.equal(app.isPanMode(video), true);
  assert.equal(video.style.getPropertyValue("cursor"), "grab");
  assert.equal(video.style.getPropertyPriority("cursor"), "important");
  assert.equal(video.style.getPropertyValue("transition"), "none");

  const repeatEvent = harness.press("KeyP", "p", { repeat: true });
  assert.equal(repeatEvent.defaultPrevented, true);
  assert.equal(app.isPanMode(video), true);

  const disableEvent = harness.press("KeyP", "p");
  assert.equal(disableEvent.defaultPrevented, true);
  assert.equal(app.isPanMode(video), false);
  assert.equal(video.style.getPropertyValue("cursor"), "");
  assert.equal(video.style.getPropertyValue("transition"), "");
  assert.equal(video.style.getPropertyValue("translate"), "");
});

test("dragging a video in pan mode moves it with translate and resets on double-click", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  harness.press("KeyP", "p");
  const down = harness.pointer("pointerdown", video, { clientX: 100, clientY: 100 });
  assert.equal(down.defaultPrevented, true);
  assert.equal(video.style.getPropertyValue("cursor"), "grabbing");

  const move = harness.pointer("pointermove", video, { clientX: 130, clientY: 140 });
  assert.equal(move.defaultPrevented, true);
  assert.equal(video.style.getPropertyValue("translate"), "30px 40px");

  const up = harness.pointer("pointerup", video, { clientX: 130, clientY: 140 });
  assert.equal(up.defaultPrevented, true);
  assert.equal(video.style.getPropertyValue("cursor"), "grab");

  const click = harness.pointer("click", video);
  assert.equal(click.defaultPrevented, true);

  const secondDown = harness.pointer("pointerdown", video, { clientX: 130, clientY: 140 });
  assert.equal(secondDown.defaultPrevented, true);
  harness.pointer("pointermove", video, { clientX: 150, clientY: 160 });
  harness.pointer("pointerup", video, { clientX: 150, clientY: 160 });
  assert.equal(video.style.getPropertyValue("translate"), "50px 60px");

  const dbl = harness.pointer("dblclick", video);
  assert.equal(dbl.defaultPrevented, true);
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(app.isPanMode(video), true);

  harness.press("KeyP", "p");
  assert.equal(app.isPanMode(video), false);
  assert.equal(video.style.getPropertyValue("cursor"), "");
});

test("exiting pan mode resets the video position and re-entering starts from the original position", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  harness.press("KeyP", "p");
  harness.pointer("pointerdown", video, { clientX: 100, clientY: 100 });
  harness.pointer("pointermove", video, { clientX: 130, clientY: 140 });
  harness.pointer("pointerup", video, { clientX: 130, clientY: 140 });
  assert.equal(video.style.getPropertyValue("translate"), "30px 40px");
  assert.equal(app.isVideoMoved(video), true);

  harness.press("KeyP", "p");
  assert.equal(app.isPanMode(video), false);
  assert.equal(video.style.getPropertyValue("cursor"), "");
  assert.equal(video.style.getPropertyValue("transition"), "");
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(app.isVideoMoved(video), false);

  harness.press("KeyP", "p");
  assert.equal(app.isPanMode(video), true);
  assert.equal(video.style.getPropertyValue("cursor"), "grab");
  assert.equal(video.style.getPropertyValue("translate"), "");

  harness.pointer("pointerdown", video, { clientX: 200, clientY: 200 });
  harness.pointer("pointermove", video, { clientX: 210, clientY: 220 });
  harness.pointer("pointerup", video, { clientX: 210, clientY: 220 });
  assert.equal(video.style.getPropertyValue("translate"), "10px 20px");

  harness.pointer("dblclick", video);
  assert.equal(video.style.getPropertyValue("translate"), "");
  assert.equal(app.isVideoMoved(video), false);
});

test("pan mode compensates for zoomed or scaled video when dragging", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, {
    rect: { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 },
    offsetWidth: 640,
    offsetHeight: 360,
  });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyP", "p");
  harness.pointer("pointerdown", video, { clientX: 100, clientY: 100 });
  harness.pointer("pointermove", video, { clientX: 200, clientY: 200 });
  harness.pointer("pointerup", video, { clientX: 200, clientY: 200 });
  assert.equal(video.style.getPropertyValue("translate"), "50px 50px");
});

test("pan mode drags when pointerdown lands on an overlay element over the video", () => {
  const document = new FakeDocument();
  const wrapper = new FakeElement("DIV", document);
  const video = makeVideo(document, {
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  const overlay = new FakeElement("DIV", document, {
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  overlay.style.setProperty("cursor", "crosshair");
  wrapper.appendChild(video);
  wrapper.appendChild(overlay);
  document.root.appendChild(wrapper);
  const harness = createHarness({ document });

  harness.press("KeyP", "p");
  harness.pointer("pointerdown", overlay, { clientX: 100, clientY: 100 });
  assert.equal(overlay.style.getPropertyValue("cursor"), "grabbing");
  harness.pointer("pointermove", overlay, { clientX: 120, clientY: 130 });
  harness.pointer("pointerup", overlay, { clientX: 120, clientY: 130 });
  assert.equal(overlay.style.getPropertyValue("cursor"), "grab");
  assert.equal(video.style.getPropertyValue("translate"), "20px 30px");

  harness.press("KeyP", "p");
  assert.equal(overlay.style.getPropertyValue("cursor"), "crosshair");
});

test("pan mode shows grab cursor over overlay elements covering the video", () => {
  const document = new FakeDocument();
  const wrapper = new FakeElement("DIV", document);
  const video = makeVideo(document, {
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  const overlay = new FakeElement("DIV", document, {
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  overlay.style.setProperty("cursor", "crosshair");
  const button = new FakeElement("BUTTON", document, {
    rect: { left: 10, top: 10, right: 50, bottom: 50, width: 40, height: 40 },
  });
  button.style.setProperty("cursor", "pointer");
  wrapper.appendChild(video);
  wrapper.appendChild(overlay);
  wrapper.appendChild(button);
  document.root.appendChild(wrapper);
  const harness = createHarness({ document });

  harness.press("KeyP", "p");
  harness.pointer("pointermove", overlay, { clientX: 100, clientY: 100 });
  assert.equal(overlay.style.getPropertyValue("cursor"), "grab");
  assert.equal(overlay.style.getPropertyPriority("cursor"), "important");

  harness.pointer("pointermove", button, { clientX: 20, clientY: 20 });
  assert.equal(overlay.style.getPropertyValue("cursor"), "crosshair");
  assert.equal(button.style.getPropertyValue("cursor"), "pointer");

  harness.pointer("pointermove", overlay, { clientX: 100, clientY: 100 });
  assert.equal(overlay.style.getPropertyValue("cursor"), "grab");

  harness.press("KeyP", "p");
  assert.equal(overlay.style.getPropertyValue("cursor"), "crosshair");
});

test("disabling the extension exits pan mode and restores the video", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  harness.press("KeyP", "p");
  harness.pointer("pointerdown", video, { clientX: 0, clientY: 0 });
  harness.pointer("pointermove", video, { clientX: 20, clientY: 30 });
  harness.pointer("pointerup", video, { clientX: 20, clientY: 30 });
  assert.equal(video.style.getPropertyValue("translate"), "20px 30px");

  harness.fakeChrome.setValue("enabled", false);
  assert.equal(app.isPanMode(video), false);
  assert.equal(video.style.getPropertyValue("cursor"), "");
  assert.equal(video.style.getPropertyValue("translate"), "");
});

test("treats playbackRate 0 as paused for J/L frame stepping", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: false, playbackRate: 0 });
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  harness.press("KeyL", "l");
  assert.ok(Math.abs(video.currentTime - (10 + 10 / 30)) < 1e-9);
  assert.equal(video.pauseCalls, 0);
});

test("handles keyboard shortcuts for a hidden video rendered on a nearby canvas", () => {
  const document = new FakeDocument();
  const wrapper = new FakeElement("DIV", document);
  const video = makeVideo(document, {
    currentTime: 10,
    duration: 60,
    paused: true,
    rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
  });
  const canvas = new FakeElement("CANVAS", document, {
    rect: { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 },
  });
  wrapper.appendChild(video);
  wrapper.appendChild(canvas);
  document.root.appendChild(wrapper);
  const harness = createHarness({ document, store: { frameStepFrames: 10 } });

  harness.press("KeyL", "l");
  assert.ok(Math.abs(video.currentTime - (10 + 10 / 30)) < 1e-9);

  video.paused = false;
  video.currentTime = 20;
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
});

test("uses an overlay-registered hidden video for keyboard shortcuts", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, {
    currentTime: 10,
    duration: 60,
    paused: true,
    rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
  });
  document.root.appendChild(video);
  const harness = createHarness({ document, store: { frameStepFrames: 10 } });
  const app = harness.sandbox.CustomVideoControlsApp;

  const ignored = harness.press("KeyL", "l");
  assert.equal(ignored.defaultPrevented, false);
  assert.equal(video.currentTime, 10);

  app.registerOverlayVideo(video);
  const handled = harness.press("KeyL", "l");
  assert.equal(handled.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - (10 + 10 / 30)) < 1e-9);

  app.unregisterOverlayVideo(video);
  video.currentTime = 10;
  const ignoredAgain = harness.press("KeyL", "l");
  assert.equal(ignoredAgain.defaultPrevented, false);
  assert.equal(video.currentTime, 10);
});

test("uses a paused playback hint from original controls for J/L frame stepping", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });
  const app = harness.sandbox.CustomVideoControlsApp;

  app.setPlaybackHint(video, true);
  harness.press("KeyL", "l");
  assert.ok(Math.abs(video.currentTime - (10 + 10 / 30)) < 1e-9);

  app.setPlaybackHint(video, false);
  video.currentTime = 20;
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);

  const activityDocument = new FakeDocument();
  const activityVideo = makeVideo(activityDocument, { currentTime: 20, duration: 60, paused: false });
  const activityHarness = createHarness({ document: activityDocument, videos: [activityVideo] });
  activityHarness.sandbox.CustomVideoControlsApp.setPlaybackHint(activityVideo, true);
  activityHarness.mediaEvent("timeupdate", activityVideo);
  activityHarness.press("KeyJ", "j");
  assert.ok(Math.abs(activityVideo.currentTime - (20 - 1 / 30)) < 1e-9);
});

test("treats a pause event as paused for J/L frame stepping", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  harness.mediaEvent("pause", video);
  harness.press("KeyL", "l");
  assert.ok(Math.abs(video.currentTime - (10 + 10 / 30)) < 1e-9);
});

test("clamps seeks to the start and end of the video", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 2, duration: 10, paused: false });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 0);

  video.currentTime = 8;
  harness.press("KeyL", "l");
  assert.equal(video.currentTime, 10);
});

test("handles live streams without a finite duration", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 100, duration: Infinity, paused: false });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 95);

  harness.press("KeyL", "l");
  assert.equal(video.currentTime, 100);
});

test("uses the stored interval and applies storage changes immediately", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 30, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], store: { seekSeconds: 10 } });

  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 20);

  harness.fakeChrome.setValue("seekSeconds", 1);
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 19);

  harness.fakeChrome.setValue("seekSeconds", 10);
  harness.press("KeyL", "l");
  assert.equal(video.currentTime, 29);

  harness.fakeChrome.setValue("seekSeconds", 7);
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 24);

  harness.fakeChrome.setValue("seekSeconds", undefined);
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 19);
});

test("falls back to 5 seconds when the initial storage read fails", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], failGet: true });

  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
});

test("does not let a stale initial read overwrite a live storage update", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], deferGet: true });

  harness.fakeChrome.setValue("seekSeconds", 10);
  harness.fakeChrome.flushPendingGets();

  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 10);
});

test("ignores shortcuts while typing in editable elements", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const input = new FakeElement("INPUT", document);
  const textarea = new FakeElement("TEXTAREA", document);
  const editable = new FakeElement("DIV", document, { isContentEditable: true });
  const editableChild = new FakeElement("SPAN", document, { isContentEditable: true });
  const textbox = new FakeElement("DIV", document, { role: "textbox" });
  const shadowHost = new FakeElement("DIV", document);
  const shadowRoot = new FakeElement("#shadow-root", document, { nodeType: 11 });
  const shadowInput = new FakeElement("INPUT", document);
  shadowHost.shadowRoot = shadowRoot;
  shadowRoot.appendChild(shadowInput);

  editable.appendChild(editableChild);
  for (const element of [input, textarea, editable, textbox, shadowHost]) {
    document.root.appendChild(element);
  }

  const harness = createHarness({ document, videos: [video] });

  for (const target of [input, textarea, editable, editableChild, textbox, shadowInput]) {
    document.activeElement = target;
    const event = harness.press("KeyJ", "j", { target });
    assert.equal(video.currentTime, 20, `expected ${target.tagName} to ignore J`);
    assert.equal(event.defaultPrevented, false);

    const arrowEvent = harness.press("ArrowRight", "ArrowRight", { target });
    assert.equal(video.currentTime, 20, `expected ${target.tagName} to ignore ArrowRight`);
    assert.equal(arrowEvent.defaultPrevented, false);

    const panEvent = harness.press("KeyP", "p", { target });
    assert.equal(panEvent.defaultPrevented, false);
    assert.equal(harness.sandbox.CustomVideoControlsApp.isPanMode(video), false);
  }

  const textNode = { nodeType: 3, parentElement: input };
  const textNodeEvent = harness.press("KeyJ", "j", { target: textNode });
  assert.equal(video.currentTime, 20);
  assert.equal(textNodeEvent.defaultPrevented, false);

  document.designMode = "on";
  document.activeElement = document.root;
  const designModeEvent = harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 20);
  assert.equal(designModeEvent.defaultPrevented, false);

  document.designMode = "off";
  document.activeElement = document.root;
  const normalEvent = harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
  assert.equal(normalEvent.defaultPrevented, true);
});

test("allows J, K, and L while a select is focused but leaves arrow keys to the select", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const select = new FakeElement("SELECT", document);
  document.root.appendChild(select);
  document.activeElement = select;
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  const backEvent = harness.press("KeyJ", "j", { target: select });
  assert.equal(backEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - (10 - 10 / 30)) < 1e-9);

  const forwardEvent = harness.press("KeyL", "l", { target: select });
  assert.equal(forwardEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - 10) < 1e-9);

  const toggleEvent = harness.press("KeyK", "k", { target: select });
  assert.equal(toggleEvent.defaultPrevented, true);
  assert.equal(video.paused, false);

  video.currentTime = 20;
  const arrowEvent = harness.press("ArrowRight", "ArrowRight", { target: select });
  assert.equal(arrowEvent.defaultPrevented, false);
  assert.equal(video.currentTime, 20);
});

test("allows J, K, and L while a range input is focused but leaves arrow keys to the input", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const range = new FakeElement("INPUT", document, { type: "range" });
  document.root.appendChild(range);
  document.activeElement = range;
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  const backEvent = harness.press("KeyJ", "j", { target: range });
  assert.equal(backEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - (10 - 10 / 30)) < 1e-9);

  const forwardEvent = harness.press("KeyL", "l", { target: range });
  assert.equal(forwardEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - 10) < 1e-9);

  const toggleEvent = harness.press("KeyK", "k", { target: range });
  assert.equal(toggleEvent.defaultPrevented, true);
  assert.equal(video.paused, false);

  video.currentTime = 20;
  const arrowEvent = harness.press("ArrowRight", "ArrowRight", { target: range });
  assert.equal(arrowEvent.defaultPrevented, false);
  assert.equal(video.currentTime, 20);
});

test("allows J, K, and L on read-only text inputs while leaving arrow keys to the input", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: true });
  const readOnlyInput = new FakeElement("INPUT", document, { type: "text", readOnly: true });
  document.root.appendChild(readOnlyInput);
  document.activeElement = readOnlyInput;
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });

  const backEvent = harness.press("KeyJ", "j", { target: readOnlyInput });
  assert.equal(backEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - (10 - 10 / 30)) < 1e-9);

  const forwardEvent = harness.press("KeyL", "l", { target: readOnlyInput });
  assert.equal(forwardEvent.defaultPrevented, true);
  assert.ok(Math.abs(video.currentTime - 10) < 1e-9);

  const toggleEvent = harness.press("KeyK", "k", { target: readOnlyInput });
  assert.equal(toggleEvent.defaultPrevented, true);
  assert.equal(video.paused, false);

  video.currentTime = 20;
  const arrowEvent = harness.press("ArrowRight", "ArrowRight", { target: readOnlyInput });
  assert.equal(arrowEvent.defaultPrevented, false);
  assert.equal(video.currentTime, 20);
});

test("ignores modifier combinations and IME composition", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video] });

  for (const props of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }, { which: 229 }]) {
    const event = harness.press("KeyJ", "j", props);
    assert.equal(video.currentTime, 20);
    assert.equal(event.defaultPrevented, false);

    const arrowEvent = harness.press("ArrowRight", "ArrowRight", props);
    assert.equal(video.currentTime, 20);
    assert.equal(arrowEvent.defaultPrevented, false);
  }

  const shiftEvent = harness.press("KeyJ", "j", { shiftKey: true });
  assert.equal(video.currentTime, 15);
  assert.equal(shiftEvent.defaultPrevented, true);
});

test("handles no video or only hidden videos without errors", () => {
  const emptyHarness = createHarness();
  for (const [code, key] of [
    ["KeyJ", "j"],
    ["KeyK", "k"],
    ["KeyL", "l"],
    ["KeyP", "p"],
    ["ArrowLeft", "ArrowLeft"],
    ["ArrowRight", "ArrowRight"],
  ]) {
    const event = emptyHarness.press(code, key);
    assert.equal(event.defaultPrevented, false);
    assert.equal(event.propagationStopped, false);
  }

  const hiddenDocument = new FakeDocument();
  const hiddenVideo = makeVideo(hiddenDocument, { rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } });
  const hiddenHarness = createHarness({ document: hiddenDocument, videos: [hiddenVideo] });
  const hiddenEvent = hiddenHarness.press("KeyK", "k");
  assert.equal(hiddenVideo.paused, true);
  assert.equal(hiddenVideo.playCalls, 0);
  assert.equal(hiddenEvent.defaultPrevented, false);

  const displayNoneDocument = new FakeDocument();
  const displayNoneVideo = makeVideo(displayNoneDocument, {
    computedStyle: { display: "none", visibility: "visible" },
  });
  const displayNoneHarness = createHarness({ document: displayNoneDocument, videos: [displayNoneVideo] });
  const displayNoneEvent = displayNoneHarness.press("KeyK", "k");
  assert.equal(displayNoneVideo.playCalls, 0);
  assert.equal(displayNoneEvent.defaultPrevented, false);

  const offscreenDocument = new FakeDocument();
  const offscreenVideo = makeVideo(offscreenDocument, {
    rect: { left: 2000, top: 0, right: 2640, bottom: 360, width: 640, height: 360 },
  });
  const offscreenHarness = createHarness({ document: offscreenDocument, videos: [offscreenVideo] });
  const offscreenEvent = offscreenHarness.press("KeyK", "k");
  assert.equal(offscreenVideo.playCalls, 0);
  assert.equal(offscreenEvent.defaultPrevented, false);

  const crossOriginDocument = new FakeDocument();
  const crossOriginFrame = new FakeElement("IFRAME", crossOriginDocument, { contentDocument: null });
  crossOriginDocument.root.appendChild(crossOriginFrame);
  const crossOriginHarness = createHarness({ document: crossOriginDocument });
  const crossOriginEvent = crossOriginHarness.press("KeyJ", "j");
  assert.equal(crossOriginEvent.defaultPrevented, false);
});

test("suppresses repeated K toggles while allowing repeated seeks", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video] });

  const firstToggle = harness.press("KeyK", "k");
  assert.equal(video.playCalls, 1);
  assert.equal(video.paused, false);
  assert.equal(firstToggle.defaultPrevented, true);

  const repeatedToggle = harness.press("KeyK", "k", { repeat: true });
  assert.equal(video.playCalls, 1);
  assert.equal(video.paused, false);
  assert.equal(repeatedToggle.defaultPrevented, true);

  const keyUp = harness.release("KeyK", "k");
  assert.equal(keyUp.defaultPrevented, true);

  harness.press("KeyK", "k");
  assert.equal(video.pauseCalls, 1);
  assert.equal(video.paused, true);

  harness.press("KeyK", "k");
  assert.equal(video.paused, false);

  const firstSeek = harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
  assert.equal(firstSeek.defaultPrevented, true);

  const repeatedSeek = harness.press("KeyJ", "j", { repeat: true });
  assert.equal(video.currentTime, 10);
  assert.equal(repeatedSeek.defaultPrevented, true);
});

test("suppresses matching keyup events and clears state on blur", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyJ", "j");
  const handledKeyUp = harness.release("KeyJ", "j");
  assert.equal(handledKeyUp.defaultPrevented, true);
  assert.equal(handledKeyUp.propagationStopped, true);
  assert.equal(handledKeyUp.immediatePropagationStopped, true);

  const secondKeyUp = harness.release("KeyJ", "j");
  assert.equal(secondKeyUp.defaultPrevented, false);

  harness.press("KeyJ", "j", { ctrlKey: true });
  const unhandledKeyUp = harness.release("KeyJ", "j");
  assert.equal(unhandledKeyUp.defaultPrevented, false);

  harness.press("KeyJ", "j");
  harness.blurWindow();
  const keyUpAfterBlur = harness.release("KeyJ", "j");
  assert.equal(keyUpAfterBlur.defaultPrevented, false);

  harness.press("KeyJ", "j");
  harness.windowTarget.dispatchEvent(new FakeEvent("blur", { target: document.root }));
  const keyUpAfterElementBlur = harness.release("KeyJ", "j");
  assert.equal(keyUpAfterElementBlur.defaultPrevented, true);
});

test("catches play() rejections and seek errors", async () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video] });

  video.playShouldReject = true;
  const playEvent = harness.press("KeyK", "k");
  assert.equal(playEvent.defaultPrevented, true);
  assert.equal(video.paused, true);
  await new Promise((resolve) => setImmediate(resolve));

  video.seekShouldThrow = true;
  const seekEvent = harness.press("KeyJ", "j");
  assert.equal(seekEvent.defaultPrevented, true);
  assert.equal(video.currentTime, 20);
});

test("chooses the playing video when multiple videos are visible", () => {
  const document = new FakeDocument();
  const largePaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPlaying = makeVideo(document, {
    paused: false,
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  const harness = createHarness({ document, videos: [largePaused, smallPlaying] });

  harness.press("KeyK", "k");
  assert.equal(smallPlaying.pauseCalls, 1);
  assert.equal(smallPlaying.paused, true);
  assert.equal(largePaused.playCalls, 0);
});

test("prefers the last active video when playback state is equal", () => {
  const document = new FakeDocument();
  const largePaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  const harness = createHarness({ document, videos: [largePaused, smallPaused] });

  harness.mediaEvent("click", smallPaused);
  harness.press("KeyK", "k");
  assert.equal(smallPaused.playCalls, 1);
  assert.equal(largePaused.playCalls, 0);
});

test("uses the video whose overlay bar was clicked for keyboard shortcuts", () => {
  const document = new FakeDocument();
  const largePaused = makeVideo(document, {
    currentTime: 20,
    duration: 60,
    paused: true,
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPlaying = makeVideo(document, {
    currentTime: 20,
    duration: 60,
    paused: false,
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  const harness = createHarness({ document, videos: [largePaused, smallPlaying] });
  const app = harness.sandbox.CustomVideoControlsApp;

  app.markActiveVideo(largePaused);
  harness.press("KeyJ", "j");
  assert.ok(Math.abs(largePaused.currentTime - (20 - 1 / 30)) < 1e-9);
  assert.equal(smallPlaying.currentTime, 20);

  harness.mediaEvent("click", smallPlaying);
  harness.press("KeyJ", "j");
  assert.equal(smallPlaying.currentTime, 15);
});

test("prefers a playing video over a paused last active video", () => {
  const document = new FakeDocument();
  const largePaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  const harness = createHarness({ document, videos: [largePaused, smallPaused] });

  harness.mediaEvent("click", largePaused);
  smallPaused.paused = false;
  harness.press("KeyK", "k");
  assert.equal(smallPaused.pauseCalls, 1);
  assert.equal(largePaused.playCalls, 0);
});

test("remembers the video that fired a media event", () => {
  const document = new FakeDocument();
  const largePaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPaused = makeVideo(document, {
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  const harness = createHarness({ document, videos: [largePaused, smallPaused] });

  harness.mediaEvent("play", smallPaused);
  harness.press("KeyK", "k");
  assert.equal(smallPaused.playCalls, 1);
  assert.equal(largePaused.playCalls, 0);
});

test("prefers focused and fullscreen videos", () => {
  const focusedDocument = new FakeDocument();
  const largePaused = makeVideo(focusedDocument, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPaused = makeVideo(focusedDocument, {
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  focusedDocument.root.appendChild(largePaused);
  focusedDocument.root.appendChild(smallPaused);
  focusedDocument.activeElement = smallPaused;
  const focusedHarness = createHarness({ document: focusedDocument });
  focusedHarness.press("KeyK", "k");
  assert.equal(smallPaused.playCalls, 1);
  assert.equal(largePaused.playCalls, 0);

  const fullscreenDocument = new FakeDocument();
  const largePaused2 = makeVideo(fullscreenDocument, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const smallPaused2 = makeVideo(fullscreenDocument, {
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  fullscreenDocument.root.appendChild(largePaused2);
  fullscreenDocument.root.appendChild(smallPaused2);
  fullscreenDocument.fullscreenElement = smallPaused2;
  const fullscreenHarness = createHarness({ document: fullscreenDocument });
  fullscreenHarness.press("KeyK", "k");
  assert.equal(smallPaused2.playCalls, 1);
  assert.equal(largePaused2.playCalls, 0);

  const containerDocument = new FakeDocument();
  const largePaused3 = makeVideo(containerDocument, {
    rect: { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 },
  });
  const container = new FakeElement("DIV", containerDocument);
  const containerVideo = makeVideo(containerDocument, {
    rect: { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 },
  });
  container.appendChild(containerVideo);
  containerDocument.root.appendChild(largePaused3);
  containerDocument.root.appendChild(container);
  containerDocument.fullscreenElement = container;
  const containerHarness = createHarness({ document: containerDocument });
  containerHarness.press("KeyK", "k");
  assert.equal(containerVideo.playCalls, 1);
  assert.equal(largePaused3.playCalls, 0);
});

test("finds videos in shadow DOM and same-origin iframes", () => {
  const shadowDocument = new FakeDocument();
  const shadowHost = new FakeElement("DIV", shadowDocument);
  const shadowRoot = new FakeElement("#shadow-root", shadowDocument, { nodeType: 11 });
  const shadowVideo = makeVideo(shadowDocument, { currentTime: 20, duration: 60, paused: false });
  shadowHost.shadowRoot = shadowRoot;
  shadowRoot.appendChild(shadowVideo);
  shadowDocument.root.appendChild(shadowHost);
  const shadowHarness = createHarness({ document: shadowDocument });
  shadowHarness.press("KeyJ", "j");
  assert.equal(shadowVideo.currentTime, 15);

  const iframeDocument = new FakeDocument();
  const iframe = new FakeElement("IFRAME", iframeDocument);
  const frameDocument = new FakeDocument();
  const frameVideo = makeVideo(frameDocument, { currentTime: 20, duration: 60, paused: false });
  frameDocument.root.appendChild(frameVideo);
  iframe.contentDocument = frameDocument;
  iframeDocument.root.appendChild(iframe);
  const iframeHarness = createHarness({ document: iframeDocument });
  frameDocument.defaultView = iframeHarness.sandbox;
  iframeHarness.press("KeyJ", "j");
  assert.equal(frameVideo.currentTime, 15);
});

test("finds focused and fullscreen videos inside shadow DOM and iframes", () => {
  const shadowFocusDocument = new FakeDocument();
  const shadowHost = new FakeElement("DIV", shadowFocusDocument);
  const shadowRoot = new FakeElement("#shadow-root", shadowFocusDocument, { nodeType: 11 });
  const shadowVideo = makeVideo(shadowFocusDocument);
  shadowHost.shadowRoot = shadowRoot;
  shadowRoot.appendChild(shadowVideo);
  shadowRoot.activeElement = shadowVideo;
  shadowFocusDocument.root.appendChild(shadowHost);
  shadowFocusDocument.activeElement = shadowHost;
  const shadowFocusHarness = createHarness({ document: shadowFocusDocument });
  shadowFocusHarness.press("KeyK", "k");
  assert.equal(shadowVideo.playCalls, 1);

  const shadowFullscreenDocument = new FakeDocument();
  const shadowFullscreenHost = new FakeElement("DIV", shadowFullscreenDocument);
  const shadowFullscreenRoot = new FakeElement("#shadow-root", shadowFullscreenDocument, { nodeType: 11 });
  const shadowFullscreenVideo = makeVideo(shadowFullscreenDocument);
  shadowFullscreenHost.shadowRoot = shadowFullscreenRoot;
  shadowFullscreenRoot.appendChild(shadowFullscreenVideo);
  shadowFullscreenDocument.root.appendChild(shadowFullscreenHost);
  shadowFullscreenDocument.fullscreenElement = shadowFullscreenHost;
  const shadowFullscreenHarness = createHarness({ document: shadowFullscreenDocument });
  shadowFullscreenHarness.press("KeyK", "k");
  assert.equal(shadowFullscreenVideo.playCalls, 1);

  const iframeFocusDocument = new FakeDocument();
  const iframe = new FakeElement("IFRAME", iframeFocusDocument);
  const frameDocument = new FakeDocument();
  const frameVideo = makeVideo(frameDocument);
  frameDocument.root.appendChild(frameVideo);
  frameDocument.activeElement = frameVideo;
  iframe.contentDocument = frameDocument;
  iframeFocusDocument.root.appendChild(iframe);
  iframeFocusDocument.activeElement = iframe;
  const iframeFocusHarness = createHarness({ document: iframeFocusDocument });
  frameDocument.defaultView = iframeFocusHarness.sandbox;
  iframeFocusHarness.press("KeyK", "k");
  assert.equal(frameVideo.playCalls, 1);

  const iframeFullscreenDocument = new FakeDocument();
  const fullscreenIframe = new FakeElement("IFRAME", iframeFullscreenDocument);
  const fullscreenFrameDocument = new FakeDocument();
  const fullscreenFrameVideo = makeVideo(fullscreenFrameDocument);
  fullscreenFrameDocument.root.appendChild(fullscreenFrameVideo);
  fullscreenFrameDocument.fullscreenElement = fullscreenFrameVideo;
  fullscreenIframe.contentDocument = fullscreenFrameDocument;
  iframeFullscreenDocument.root.appendChild(fullscreenIframe);
  iframeFullscreenDocument.fullscreenElement = fullscreenIframe;
  const iframeFullscreenHarness = createHarness({ document: iframeFullscreenDocument });
  fullscreenFrameDocument.defaultView = iframeFullscreenHarness.sandbox;
  iframeFullscreenHarness.press("KeyK", "k");
  assert.equal(fullscreenFrameVideo.playCalls, 1);
});

test("supports uppercase keys, key fallback, and physical key codes", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyJ", "J");
  assert.equal(video.currentTime, 15);

  harness.press("", "j");
  assert.equal(video.currentTime, 10);

  harness.press("KeyL", "c");
  assert.equal(video.currentTime, 15);

  const unrelated = harness.press("", "x");
  assert.equal(video.currentTime, 15);
  assert.equal(unrelated.defaultPrevented, false);

  video.paused = true;
  harness.press("KeyK", "k");
  assert.equal(video.playCalls, 1);
});

test("toggles an ended video back into playback", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 60, duration: 60, paused: true, ended: true });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyK", "k");
  assert.equal(video.playCalls, 1);
  assert.equal(video.paused, false);
  assert.equal(video.ended, false);
});

test("ignores unrelated keys", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video] });

  const event = harness.press("KeyA", "a");
  assert.equal(video.currentTime, 20);
  assert.equal(event.defaultPrevented, false);
});

test("exposes frame step settings and persists changes", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video], store: { frameStepFrames: 10 } });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.ok(app);
  assert.equal(app.getFrameStepFrames(), 10);
  assert.equal(app.getSeekSeconds(), 5);

  let notifications = 0;
  const unsubscribe = app.onSettingsChanged(() => {
    notifications += 1;
  });

  harness.fakeChrome.setValue("frameStepFrames", 15);
  assert.equal(app.getFrameStepFrames(), 15);
  assert.equal(notifications, 1);

  harness.fakeChrome.setValue("seekSeconds", 10);
  assert.equal(app.getSeekSeconds(), 10);
  assert.equal(notifications, 2);

  assert.equal(app.setFrameStepFrames(30), 30);
  assert.equal(app.getFrameStepFrames(), 30);
  assert.equal(harness.fakeChrome.store.frameStepFrames, 30);
  assert.equal(notifications, 3);

  harness.fakeChrome.setValue("frameStepFrames", 7);
  assert.equal(app.getFrameStepFrames(), 1);
  assert.equal(notifications, 4);

  unsubscribe();
  harness.fakeChrome.setValue("frameStepFrames", 5);
  assert.equal(app.getFrameStepFrames(), 5);
  assert.equal(notifications, 4);
});

test("exposes seek interval settings and persists changes", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video], store: { seekSeconds: 3 } });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.equal(app.getSeekSeconds(), 3);
  let notifications = 0;
  const unsubscribe = app.onSettingsChanged(() => {
    notifications += 1;
  });

  assert.equal(app.setSeekSeconds(10), 10);
  assert.equal(app.getSeekSeconds(), 10);
  assert.equal(harness.fakeChrome.store.seekSeconds, 10);
  assert.equal(notifications, 1);

  assert.equal(app.setSeekSeconds(7), 5);
  assert.equal(app.getSeekSeconds(), 5);
  assert.equal(harness.fakeChrome.store.seekSeconds, 5);
  assert.equal(notifications, 2);

  unsubscribe();
});

test("exposes playback rate settings, applies them to the active video, and persists changes", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video], store: { playbackRate: 1.2 } });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.equal(app.getPlaybackRate(), 1.2);
  assert.equal(video.playbackRate, 1.2);

  let notifications = 0;
  const unsubscribe = app.onSettingsChanged(() => {
    notifications += 1;
  });

  assert.equal(app.setPlaybackRate(1.25), 1.25);
  assert.equal(app.getPlaybackRate(), 1.25);
  assert.equal(video.playbackRate, 1.25);
  assert.equal(harness.fakeChrome.store.playbackRate, 1.25);
  assert.equal(notifications, 1);

  assert.equal(app.setPlaybackRate(1.5), 1);
  assert.equal(app.getPlaybackRate(), 1);
  assert.equal(video.playbackRate, 1);
  assert.equal(harness.fakeChrome.store.playbackRate, 1);
  assert.equal(notifications, 2);

  harness.fakeChrome.setValue("playbackRate", 1.15);
  assert.equal(app.getPlaybackRate(), 1.15);
  assert.equal(video.playbackRate, 1.15);
  assert.equal(notifications, 3);

  harness.fakeChrome.setValue("playbackRate", 9);
  assert.equal(app.getPlaybackRate(), 1);
  assert.equal(video.playbackRate, 1);
  assert.equal(notifications, 4);

  unsubscribe();
});

test("applies the stored playback rate when a video starts playing", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: true });
  const harness = createHarness({ document, videos: [video], store: { playbackRate: 1.1 } });

  video.playbackRate = 1;
  harness.mediaEvent("play", video);
  assert.equal(video.playbackRate, 1.1);
});

test("loads a stored disabled state and ignores shortcuts until enabled", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video], store: { enabled: false } });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.equal(app.isEnabled(), false);
  const disabledEvent = harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 20);
  assert.equal(disabledEvent.defaultPrevented, false);
  const disabledPanEvent = harness.press("KeyP", "p");
  assert.equal(disabledPanEvent.defaultPrevented, false);
  assert.equal(app.isPanMode(video), false);

  harness.fakeChrome.setValue("enabled", true);
  assert.equal(app.isEnabled(), true);
  const enabledEvent = harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
  assert.equal(enabledEvent.defaultPrevented, true);
});

test("persists enabled changes through the app API and clears handled keys", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.equal(app.isEnabled(), true);
  let snapshot = null;
  const unsubscribe = app.onSettingsChanged((value) => {
    snapshot = value;
  });

  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);

  assert.equal(app.setEnabled(false), false);
  assert.equal(app.isEnabled(), false);
  assert.equal(harness.fakeChrome.store.enabled, false);
  assert.equal(snapshot.enabled, false);

  const disabledEvent = harness.press("KeyK", "k");
  assert.equal(video.playCalls, 0);
  assert.equal(disabledEvent.defaultPrevented, false);

  const keyUp = harness.release("KeyJ", "j");
  assert.equal(keyUp.defaultPrevented, false);

  assert.equal(app.setEnabled(true), true);
  assert.equal(app.isEnabled(), true);
  assert.equal(harness.fakeChrome.store.enabled, true);
  assert.equal(snapshot.enabled, true);

  video.paused = true;
  harness.press("KeyK", "k");
  assert.equal(video.playCalls, 1);
  assert.equal(video.paused, false);

  unsubscribe();
});

test("clears handled keys when disabled from storage", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 20, duration: 60 });
  const harness = createHarness({ document, videos: [video] });

  harness.press("KeyJ", "j");
  harness.fakeChrome.setValue("enabled", false);
  const keyUp = harness.release("KeyJ", "j");
  assert.equal(keyUp.defaultPrevented, false);
  assert.equal(harness.sandbox.CustomVideoControlsApp.isEnabled(), false);
});

test("steps frames using the 30 fps fallback and pauses playback", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60, paused: false });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  app.stepFrames(video, 1);
  assert.equal(video.paused, true);
  assert.equal(video.pauseCalls, 1);
  assert.ok(Math.abs(video.currentTime - (10 + 1 / 30)) < 1e-9);

  video.currentTime = 0;
  app.stepFrames(video, -5);
  assert.equal(video.currentTime, 0);

  video.currentTime = 60;
  app.stepFrames(video, 5);
  assert.equal(video.currentTime, 60);
});

test("estimates frame rate from requestVideoFrameCallback", () => {
  const document = new FakeDocument();
  const video = makeVideo(document, { currentTime: 10, duration: 60 });
  const harness = createHarness({ document, videos: [video] });
  const app = harness.sandbox.CustomVideoControlsApp;

  harness.mediaEvent("play", video);
  video.emitVideoFrame(0);
  video.emitVideoFrame(1 / 24);
  video.emitVideoFrame(2 / 24);
  video.emitVideoFrame(3 / 24);

  assert.ok(Math.abs(app.getFrameRate(video) - 24) < 0.01);
  app.stepFrames(video, 1);
  assert.ok(Math.abs(video.currentTime - (10 + 1 / 24)) < 1e-9);
});

test("getDocumentVideos excludes same-origin iframe videos", () => {
  const document = new FakeDocument();
  const topVideo = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  document.root.appendChild(topVideo);

  const iframe = new FakeElement("IFRAME", document);
  const frameDocument = new FakeDocument();
  const frameVideo = makeVideo(frameDocument, { currentTime: 20, duration: 60 });
  frameDocument.root.appendChild(frameVideo);
  iframe.contentDocument = frameDocument;
  document.root.appendChild(iframe);

  const harness = createHarness({ document });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.deepEqual(app.getDocumentVideos(), [topVideo]);

  harness.press("KeyJ", "j");
  assert.equal(topVideo.currentTime, 15);
  assert.equal(frameVideo.currentTime, 20);
});

test("finds videos inside closed shadow roots via chrome.dom", () => {
  const document = new FakeDocument();
  const host = new FakeElement("DIV", document);
  const closedRoot = new FakeElement("#shadow-root", document, { nodeType: 11 });
  const video = makeVideo(document, { currentTime: 20, duration: 60, paused: false });
  closedRoot.appendChild(video);
  host.closedShadowRoot = closedRoot;
  document.root.appendChild(host);

  const harness = createHarness({ document });
  const app = harness.sandbox.CustomVideoControlsApp;

  assert.deepEqual(app.getDocumentVideos(), [video]);
  harness.press("KeyJ", "j");
  assert.equal(video.currentTime, 15);
});

test("exits quietly when the shared settings module is missing", () => {
  assert.doesNotThrow(() => {
    vm.runInNewContext(contentSource, {});
  });
});
