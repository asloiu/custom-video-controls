# Custom Video Controls

A lightweight Chrome extension (Manifest V3) that adds an in-player control bar to standard HTML5 videos, replaces detected site custom control buttons at their exact position, and provides `J` / `K` / `L` keyboard shortcuts, independent of a website's built-in shortcuts.

## Features

- Five-button control bar matching the requested layout: **Undo/Rewind** (counterclockwise arrow), **Skip back**, **Play/Pause** toggle, **Skip forward**, and **Redo/Forward** (clockwise arrow).
- When a site's own custom player controls are detected near the video, the extension hides those original buttons and places its five-button bar exactly over their combined rectangle, preserving other original controls such as timecode, volume, and fullscreen. If no original controls are detected, the bar sits at the bottom of the video.
- Hides native video controls (`video.controls = false` plus a CSS backup) so the extension bar is the visible control surface.
- Playback speed selector with `1x`, `1.1x`, `1.15x`, `1.2x`, and `1.25x` options in both the popup and the on-video control bar. The selected speed is saved in `chrome.storage.local` and applied to the active video.
- Frame navigation by `1`, `5`, `10`, `15`, or `30` frames per step. The default is `1` frame. Choose the frame step in the popup or from the frame selector in the on-video control bar; the bar's **Skip back** / **Skip forward** buttons, `J`/`L` while paused, and `←`/`→` when no event panel is present use it.
- Frame stepping pauses playback first, then seeks by the selected number of frames.
- Frame rate is estimated from `requestVideoFrameCallback` (clamped to 20–120 fps, with a 30 fps fallback until measured).
- **Undo/Rewind** and **Redo/Forward** seek by the selected interval; **Skip back** and **Skip forward** step frames; **Play/Pause** is a single toggle button whose icon and label switch with playback state.
- `J` / `L` are context-aware: while the video is playing, they seek backward/forward by the selected interval; while the video is paused, they step backward/forward by the selected frame step.
- `K` toggles play/pause.
- `←` / `→` navigate an event panel when one is present: the extension queries the DOM for event play buttons and computes the nearest previous or next event relative to `video.currentTime`, then programmatically clicks that row's play button so the video jumps to the event's timestamp. Moving the video to a different timestamp immediately changes where the arrows navigate, even if the last clicked event row is far away. At the first event the key is consumed without stepping frames. At the last loaded event, if a visible `Load more events` button exists, the extension clicks it, waits for the new rows, and keeps loading further batches until the dragged timestamp is covered and a next row exists; if no such event exists, the key is consumed without jumping back to the last clicked row. The active event row is highlighted with a blue accent (`cvc-row-focus`), and the highlight follows arrow navigation, manual event play clicks, load-more completion, and video seeks/playback. When no event play buttons are found, `←` / `→` fall back to stepping backward/forward by the selected frame step (pausing playback first if needed). A minimal text-only stack (`cvc-action-stack`) in the top-left corner shows the previous, present, and next action tags vertically. When an upcoming tag's timestamp is reached, it smoothly slides from the next position into the present position and is highlighted while the video is within that tag's truncated-second window. Once that action has occurred, the present tag slides up into the previous position, leaving the present row clear for the next tag to slide in when its timestamp is reached. Previous and next tags stay slightly blurred.
- `I` opens the edit interface for the currently selected action tag by clicking that event row's Edit button (the same row selected by arrow navigation and highlighted with `cvc-row-focus`). If no event row or Edit button is available, `I` is left untouched.
- `D` deletes the currently selected action tag by clicking that event row's Delete button. If no event row or Delete button is available, `D` is left untouched.
- Clicking the field-position pitch in the event edit/new form automatically clicks **Save event** once that button becomes enabled, including when multiple options are selected and the label becomes **Save events** or **Save 2 events**. The click on the pitch is left untouched so the site can set the position first.
- The event edit/new modal uses a slightly dark translucent background (`rgba(10, 10, 10, 0.55)`) and its backdrop blur is removed, so the gameplay remains visible behind the form while the text stays readable.
- Clicking the **Duel** event button automatically selects **Ground** as the duel type. The user can still click **Aerial** afterward, and clicking **Duel** again resets the duel type to **Ground**.
- Clicking **Corner** or **Throw In** automatically selects **Passes**. The user can still click **Passes** afterward to change it, and clicking **Passes** immediately after Corner/Throw In cancels the pending auto-select.
- `P` toggles grab/pan mode on the active video. The cursor changes to `grab` over the video and any site overlay elements covering it, and clicking and dragging moves the video freely around the page. The control bar stays static and visible in its original position while the video moves. Pressing `P` again exits pan mode and resets the video to its default position and cursor, exactly as it was before entering pan mode. Double-click the video while in pan mode to reset its position without exiting.
- The control bar stays visible and stationary: it does not auto-hide during playback or idle time, and it does not move offscreen when the video is panned or zoomed.
- Choose `1`, `3`, `5`, or `10` seconds for `J`/`L` and the Undo/Redo buttons in the popup or from the seek interval selector in the on-video control bar. The default is `5` seconds.
- Global **On/Off** switch in the popup header. When off, the control bar is removed, detected original controls are restored, native video controls are restored, and `J`/`K`/`L`/`←`/`→` are ignored; turning it back on restores the bar and shortcuts immediately.
- Settings are stored with `chrome.storage.local` and apply immediately to open tabs.
- The bar tracks the video's position and size on scroll, resize, layout changes, and fullscreen container changes.
- Finds videos in open and closed shadow roots (using `chrome.dom.openOrClosedShadowRoot` where available) and moves into modal dialogs, popovers, or fullscreen containers that host the player.
- Falls back to a nearby visible `<canvas>` when a player hides the `<video>` element and renders frames on a canvas, for both the overlay and keyboard shortcuts. Keyboard shortcuts also target any video controlled by the overlay even if the `<video>` element is hidden.
- Shortcuts are ignored while typing in editable text inputs, textareas, contenteditable elements, or `role="textbox"` elements. When a `<select>`, a non-text input (such as a range slider or checkbox), or a read-only input is focused, `J`/`K`/`L` still control the video while `←`/`→` remain available for changing the focused control. The on-video frame, seek, and speed selectors blur themselves after a change so `←`/`→` immediately return to event navigation.
- Ctrl/Cmd/Alt combinations and IME composition are ignored.
- Capture-phase key handling blocks conflicting website `J`/`K`/`L` and `←`/`→` shortcuts when a video is present.
- Supports iframes where content-script permissions allow (`all_frames: true`, `match_about_blank: true`, and `match_origin_as_fallback: true` where supported), including `about:blank`, `srcdoc`, `data:`, and `blob:` frames created by a matching page.
- Handles pages without a video, hidden videos, live streams, and rejected `play()` promises without throwing.
- Silences the browser's unhandled `play()` promise rejection when playback is interrupted by pause or seek (for example, clicking Play then Pause quickly), so the console does not show "The play() request was interrupted by a call to pause()."
- No background service worker, no network requests, no accounts, and no external libraries. (The optional demo pages load a public sample video; the extension itself makes no network requests.)

## Project structure

```text
Extension/
├── manifest.json          # Manifest V3 configuration
├── settings.js            # Shared defaults, allowed values, normalization
├── content.js             # Keyboard handling, video control API, frame stepping
├── main-world.js          # Silences unhandled play() promise rejections in the page
├── overlay.js             # Five-button in-player bar; replaces detected original controls (open shadow DOM)
├── content.css            # Hides native WebKit media controls as a backup
├── popup.html             # Popup markup
├── popup.css              # Popup styles (light/dark)
├── popup.js               # Popup storage + UI logic
├── demo/                  # Local manual test pages
│   ├── index.html
│   ├── events.html
│   ├── events.js
│   ├── frame.html
│   ├── no-video.html
│   ├── demo.css
│   └── demo.js
├── tests/                 # Node built-in test runner tests (no dependencies)
│   ├── helpers/fake-dom.js
│   ├── helpers/fake-overlay-dom.js
│   ├── settings.test.js
│   ├── content.test.js
│   ├── popup.test.js
│   ├── overlay.test.js
│   ├── main-world.test.js
│   └── manifest.test.js
├── package.json           # Test script; no runtime dependencies
└── README.md
```

`tests/`, `demo/`, `package.json`, and `README.md` are development files. Chrome only needs `manifest.json` and the files it references (`settings.js`, `content.js`, `main-world.js`, `overlay.js`, `content.css`, `popup.html`, `popup.css`, `popup.js`). The manifest intentionally omits toolbar icons so the unpacked extension loads without binary assets; Chrome supplies a generic icon, while the popup carries its own inline SVG branding.

## Installation (Chrome / Edge / Brave)

1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder — the folder that contains `manifest.json`.
5. Pin **Custom Video Controls** from the extensions menu.
6. Reload any tabs that were already open before installing, so the content script is injected.

To update after editing files: click the reload icon on the extension card, then reload the test tab.

### Local `file://` pages

Chrome does not inject content scripts into `file://` pages by default. If you want to open `demo/index.html` directly from disk, open the extension's **Details** page and enable **Allow access to file URLs**. Otherwise, serve the folder over `http://localhost` (recommended; see Testing).

## Usage

- Open any page with a standard HTML5 `<video>` (for example, the demo page or a site like YouTube).
- A dark five-button control bar appears at the bottom of the video. If the site has its own custom control buttons near the video, the extension hides those buttons and places its five-button bar exactly over their position; other original controls such as timecode, volume, and fullscreen remain visible. Native video controls are hidden.
- Use the bar buttons:
  - **Undo/Rewind** (counterclockwise arrow) seeks backward by the selected interval.
  - **Skip back** steps backward by the selected frame step. If the video is playing, it pauses first.
  - **Play/Pause** toggles playback; the icon and label switch between Play and Pause.
  - **Skip forward** steps forward by the selected frame step. If the video is playing, it pauses first.
  - **Redo/Forward** (clockwise arrow) seeks forward by the selected interval.
- Press `J` / `L` to go backward/forward: while the video is playing, they seek by the selected interval; while the video is paused, they step by the selected frame step.
- Press `K` to play/pause.
- Press `←` / `→` to move to the previous/next event play button when an event panel is present; the extension determines the active event and clicks the adjacent button so the video jumps to its timestamp. If no event panel is found, `←` / `→` step backward/forward by the selected frame step (pausing first if playing).
- Press `I` to open the edit interface for the currently selected action tag; the extension clicks that row's Edit button. Press `D` to delete the selected action tag by clicking that row's Delete button. In the edit/new form, clicking the field-position pitch automatically clicks **Save event** once it is enabled, clicking **Duel** automatically selects **Ground** while still allowing **Aerial** to be chosen afterward, and clicking **Corner** or **Throw In** automatically selects **Passes**.
- Press `P` to toggle grab mode. The cursor over the video becomes a grab hand; click and drag to move the video freely. Press `P` again to exit grab mode; the video resets to its original position and the cursor returns to normal. Double-click the video while in grab mode to reset its position without exiting.
- Click the extension icon to change:
  - **On/Off** switch in the header: turn the extension off to remove the bar, restore detected original controls and native controls, and stop intercepting `J`/`K`/`L`; turn it back on to re-enable everything.
  - Seek interval: `1 second`, `3 seconds`, `5 seconds` (default), or `10 seconds`. The same selector is available directly in the on-video control bar next to the frame selector; changing either one updates the other and the Undo/Redo labels immediately.
  - Frame step: `1 frame` (default), `5`, `10`, `15`, or `30` frames. The same selector is available directly in the on-video control bar next to the five buttons; changing either one updates the other and the bar's Skip back/Skip forward labels immediately.
  - Playback speed: `1x` (default), `1.1x`, `1.15x`, `1.2x`, or `1.25x`. The same selector is available in the on-video control bar; changing either one updates the other and applies the speed to the active video immediately.
- The popup saves automatically. Changes apply to open tabs immediately; no browser restart or page reload is needed.
- Shortcuts are ignored while focus is in an editable text input, textarea, contenteditable element, or `role="textbox"` element. If focus is on a `<select>`, a non-text input such as a range slider or checkbox, or a read-only input, `J`/`K`/`L` still control the video, while `←`/`→` change the focused control. The on-video frame, seek, and speed selectors blur after a change, so `←`/`→` navigate events again without clicking the video first. Ctrl/Cmd/Alt combinations are left to the browser and website.

## How it works

- `manifest.json` declares an isolated-world content script (`settings.js`, `content.js`, `overlay.js`) and stylesheet (`content.css`) on `<all_urls>` at `document_start`, with `all_frames: true`, `match_about_blank: true`, and `match_origin_as_fallback: true`. It also declares a small `MAIN`-world content script (`main-world.js`) at `document_start` in all frames. The only permission is `storage`.
- `main-world.js` wraps `HTMLMediaElement.prototype.play` so every returned promise gets a rejection handler while the original promise is still returned to callers. This prevents the page's unhandled "The play() request was interrupted by a call to pause()." console error when the extension pauses or steps frames while a play request is still pending.
- `content.js` registers capture-phase `keydown` and `keyup` listeners on `window` before page scripts run. When enabled and a `J`/`K`/`L`/`P`/`I`/`D` or `←`/`→` keydown occurs outside an editable target and a visible/active video exists, it performs the action and calls `preventDefault()`, `stopPropagation()`, and `stopImmediatePropagation()`. `J`/`L` seek by the selected interval while playing and step by the selected frame step while paused; `←`/`→` navigate event play buttons when an event panel is present and otherwise step frames; `I` clicks the Edit button and `D` clicks the Delete button for the currently selected event row (each is left untouched when that button is unavailable); `P` toggles grab/pan mode. Matching `keyup` events are also suppressed so sites that act on key release do not fire. When disabled, these handlers return without intercepting anything.
- Event-panel navigation scans the light DOM for `button`, `a`, and `[role="button"]` elements. It first looks for event rows that have a play button next to an Edit button (and usually Delete): the play button closest to Edit in the row is treated as the event play button, so the left-side play icon and the Edit/Delete buttons are not clicked. It also merges timestamp-bearing play buttons from rows that are temporarily in edit mode (for example, a first row showing Save/Cancel instead of Edit). On the target site this matches rows with `data-event-index`, `data-current="true"` on the active row, and right-side buttons titled `Jump to frame`, `Edit event`, and `Delete`. If no Edit-adjacent play button is found, it falls back to buttons with event/chapter/marker/timestamp/play markers, a timestamp in their text or time-related data attributes, or placement inside a panel whose class/id/aria-label mentions events, chapters, timeline, markers, transcript, playlist, segments, highlights, bookmarks, or cues. Utility controls (close, delete, settings, filter, search, fullscreen, volume, next/previous pagination, Save/Cancel, etc.) are excluded. Event-tray utility buttons such as `Follow video`, `Pop out event tray`, and `Tag off-camera event` are also excluded. Buttons inside the event edit/new modal are also excluded from event candidates and click-anchor tracking, so modal controls such as Duel, Passes, or the pitch SVG are not mistaken for event rows. The overlay's frame, seek, and speed selects blur after a change so arrow keys navigate events instead of changing a focused dropdown. When a row's `Jump to frame` button seeks to a different time than the displayed timestamp (for example, the row text shows `#20:21` but the button seeks to `21.605` seconds), the extension records the actual `video.currentTime` after the click and uses it for subsequent navigation, while the action stack keeps showing the row's displayed timestamp. This keeps `←`/`→` advancing row-by-row through duplicate timestamps instead of repeatedly clicking the same row. Navigation is computed from `video.currentTime`: the extension finds the timestamp group at or before the current time (using a 1s tolerance because the site truncates displayed timestamps to whole seconds) and steps row-by-row through every action tag in DOM order, including multiple rows that share the same timestamp. When the video is in a gap after a timestamp group, `→` goes to the first row of the next timestamp group and `←` goes to the last row of the current group. A recently clicked or navigated row is used as the current row only while its timestamp matches the current timestamp group, so seeking the video to a different timestamp immediately changes where the arrows navigate. Rows without timestamps use the last clicked row as an anchor. Active markers (`aria-current`, `aria-pressed`, `aria-selected`, `data-active`/`data-current`/`data-selected`/`data-playing`, `data-state`/`data-status`, or active/current/selected/playing/now classes) are used for highlighting and as a fallback when rows have no timestamps, but stale active markers do not override the video timestamp. When the video is seeked past the last loaded event, the extension preloads further event batches in the background (via `MutationObserver` and a polling fallback) until the loaded rows cover the current timestamp. When moving right from the last loaded event, a visible `Load more events` button is clicked and the extension keeps loading further batches (up to 100) until the dragged timestamp is covered and a next row exists; if none exists, it stops without jumping back to the last clicked row. Left-arrow also waits for loading to cover the current timestamp instead of jumping to the last already-loaded event. The previous/next button is clicked with `element.click()` (or a dispatched `MouseEvent` fallback), and the arrow key is suppressed. Each candidate also records its row's Edit and Delete buttons; pressing `I` clicks the Edit button and pressing `D` clicks the Delete button for the active candidate (the same row selected by the video timestamp, active markers, or arrow anchor), suppressing the key only when the corresponding button was clicked. A capture-phase click listener also recognizes the field-position pitch SVG (viewBox `0 0 400 300` with the crosshair cursor class) and schedules a short poll for the nearest visible **Save event** button; the matcher accepts singular, plural, and numbered labels such as `Save event`, `Save events`, and `Save 2 events`. Once that button is enabled, it is clicked automatically, and the debug payload records the last auto-save attempt under `lastFieldPositionAutoSave`. The pitch click itself is not prevented, so the site still sets the position first. `content.css` overrides the event modal panel (`div.dark[class*="w-[min("]`) to `rgba(10, 10, 10, 0.55)` and the modal backdrop (`div.fixed.inset-0[class*="z-[60]"][class*="backdrop-blur-sm"]`) to `rgba(0, 0, 0, 0.15)` with `backdrop-filter: none`, keeping the gameplay visible behind the form. The same click listener recognizes the **Duel** event button (button text `Duel` with a `Duel` title and `aria-pressed`) and schedules a short poll for the **Ground** duel-type button in the same modal; once Duel is pressed and Ground is not already pressed, it clicks Ground. Clicking **Aerial** after Duel cancels the pending auto-select, and clicking Duel again resets to Ground. The same click listener recognizes the **Corner** and **Throw In** set-piece buttons (button text with `aria-pressed`) and schedules a short poll for the **Passes** event button in the same modal; once the set-piece button is pressed and Passes is not already pressed, it clicks Passes. Clicking **Passes** after Corner/Throw In cancels the pending auto-select. The active event row receives the `cvc-row-focus` class, which adds a blue accent background, inset bar, and outline via `content.css`; the highlight is refreshed on arrow navigation, manual event play clicks, load-more completion, and media seek/timeupdate events. The same refresh extracts action-tag descriptions from non-button text spans (excluding timestamp labels) and renders a fixed top-left `cvc-action-stack` with three text-only rows (previous, present, next). When `video.currentTime` reaches an upcoming tag's timestamp, the tag starts at the next position and slides into the present position over 0.35s while highlighted; once the tag's truncated-second window ends, the present tag slides into the previous position over 0.35s and the old previous tag fades out, leaving the present row clear for the next tag. Transitions are driven by `video.currentTime` and updated on `requestAnimationFrame` while playing; when paused or ended, the stack snaps to the settled state. Previous and next rows are blurred. If no event play buttons are found, the existing frame-step path runs.
- Pan mode stores the video's original inline `cursor`, `transition`, and `translate` styles, sets `cursor: grab !important` and `transition: none !important`, and uses capture-phase `pointerdown`/`pointermove`/`pointerup` listeners to update a CSS `translate` offset directly on every pointer move (no smoothing, interpolation, or inertia). It compensates for zoomed or scaled video by dividing viewport pointer deltas by the video's rendered-to-layout scale, so the content tracks the cursor immediately even when zoomed. It also tracks the element under the pointer and temporarily overrides that element's cursor to `grab` when it is a non-interactive overlay covering the video, so site overlays that set their own cursor (such as crosshair) do not hide the open-hand cursor. The cursor switches to `grabbing` during the drag, a drag suppresses the following click, and double-click resets the offset while staying in pan mode. Pressing `P` again exits pan mode, resets the offset to zero, restores the original cursor and transition, and returns the video to its default position; disabling the extension also resets the position. `content.js` dispatches `cvc-video-transform` and `cvc-pan-mode-change` document events so the overlay bar stays static at the original control location (or the original video bottom for the fallback bar) while the video moves, and remains visible instead of following the video offscreen.
- The active video is chosen from all `<video>` elements in the document, open and closed shadow roots (via `chrome.dom.openOrClosedShadowRoot` where available), and same-origin iframes. Preference order: fullscreen, focused, playing, last active, then largest visible area. Hidden/offscreen videos are ignored unless focused or fullscreen.
- Seeking clamps to `[0, duration]` when duration is finite and positive. `play()` rejections and seek errors are caught silently.
- `content.js` exposes a small internal API (`CustomVideoControlsApp`) used by `overlay.js` for playback, seeking, frame stepping, frame-rate lookup, document video discovery, and settings-change notifications.
- `overlay.js` creates a fixed-position `<cvc-overlay>` host with an open shadow root for each document video. The host contains the five-button bar (Undo/Rewind, Skip back, Play/Pause, Skip forward, Redo/Forward) plus compact frame-step and seek-interval `<select>` controls next to them. The selects write through `CustomVideoControlsApp.setFrameStepFrames` and `CustomVideoControlsApp.setSeekSeconds`, so they stay in sync with the popup and `chrome.storage.local`. It hides native controls, observes DOM mutations and video resizes, and repositions on scroll/resize. When the extension is disabled, it destroys all overlay controllers, restores detected original controls, restores each video's original native-controls state, and removes the `cvc-controlled` class.
- To replace original controls, `overlay.js` scans the video's ancestor chain for `button` and `[role="button"]` elements near the video whose accessible names (`aria-label`, `title`, `data-testid`, `data-test`, `name`, text) or class/id names match play/pause, skip, rewind/forward, back/next/previous, undo/redo/replay, or step. It groups candidates into rows, chooses the row with the most controls (at least three), hides those original buttons with `visibility: hidden` and `pointer-events: none`, and positions the host over their combined bounding rectangle (expanded to at least 284×36 px and centered so the frame and seek selectors fit). The bar gets an `is-replacement` class for a transparent, icon-only look so the original control-bar background shows through. Other original controls are left untouched. If no matching row is found, the bar falls back to the bottom of the video. Restoring on disable/destroy removes the inline visibility/pointer-events overrides.
- When a site fullscreens a container around the video, the overlay host moves into that fullscreen container so the bar remains visible. It also moves into a modal dialog, open popover, or shadow host that contains the player. If the `<video>` element itself is fullscreen, the overlay cannot render inside it, so native controls are restored as a fallback until fullscreen exits.
- If a player hides the `<video>` element and renders frames on a nearby visible `<canvas>`, the overlay uses the canvas rectangle as its fallback target while still controlling the underlying video.
- `content.css` hides WebKit media-control pseudo-elements on `video.cvc-controlled` as a backup to `video.controls = false`.
- `popup.js` reads/writes `seekSeconds`, `frameStepFrames`, and `enabled` through `chrome.storage.local`. `content.js` listens to `chrome.storage.onChanged` and updates its in-memory settings immediately. Playback speed is stored under `playbackRate`, normalized to `1`, `1.1`, `1.15`, `1.2`, or `1.25`, and applied through `CustomVideoControlsApp.setPlaybackRate` / `applyPlaybackRate`; the overlay bar and popup both reflect the current speed.
- `settings.js` is shared by the popup, content script, overlay, and tests. It normalizes stored values to `1`, `3`, `5`, or `10` seconds (fallback `5`), `1`, `5`, `10`, `15`, or `30` frames (fallback `1`), `1`, `1.1`, `1.15`, `1.2`, or `1.25` playback speed (fallback `1`), and the enabled flag (fallback `true`).

## Testing

### Automated tests

Requires Node.js 18 or newer. No dependencies to install.

```bash
npm test
```

The suite uses Node's built-in test runner and covers:

- Settings normalization and defaults for seek intervals, frame steps, and the enabled flag.
- Main-world `play()` promise handling, including idempotent injection and non-promise results.
- `J`/`K`/`L` actions, context-aware `J`/`L` seeking while playing and frame stepping while paused, `←`/`→` event-panel navigation (play button next to Edit/Delete in event rows, row active state on the row or its left play icon, row timestamp fallback, explicit active state, previous/next clicks, boundary no-op, plain buttons inside an event panel, ignoring navigation outside the panel, ignoring buttons inside the event modal, ignoring event-tray utility buttons, learning actual jump times when the site button seeks to a different time than the row text, blurring bar selects after a change) with frame stepping fallback, `I` editing and `D` deletion of the selected action tag (Edit/Delete button clicks, no-op without the corresponding button, repeat guard, ignored while typing), field-position pitch click auto-clicking an enabled **Save event** button (including plural/numbered labels), Duel click auto-selecting Ground while preserving Aerial, Corner/Throw In click auto-selecting Passes, translucent event modal background with no backdrop blur, playback speed selection (`1x`, `1.1x`, `1.15x`, `1.2x`, `1.25x`) in the bar and popup with storage sync and active-video application, `P` pan/grab mode toggling, grab/grabbing cursor over video and overlay elements, pointer dragging with CSS `translate`, zoom/scale compensation, resetting the video position when exiting pan mode, double-click reset, disabling cleanup, clamping, live streams, storage loading, live updates, and disabled-mode shortcut suppression.
- Editable-target, modifier, IME, and repeat-key handling.
- Keyup suppression, blur cleanup, play rejection, and seek errors.
- Frame-step persistence, storage sync, 30 fps fallback, `requestVideoFrameCallback` estimation, and pause-before-step behavior.
- No-video, hidden-video, hidden-video-with-canvas-fallback, offscreen-video, and cross-origin iframe cases.
- Active-video selection across multiple videos, shadow DOM, and same-origin iframes.
- Overlay creation, native-control hiding, five-button bar, frame-step and seek-interval selectors in the bar, play/pause toggle state, rewind/forward, frame stepping, settings sync, original-control detection/hiding/exact positioning/restoration (including `role="button"` and class-only controls, while excluding event panel play buttons), fallback bottom bar, static bar positioning while the video is panned, propagation stopping, dynamic video add/remove, cleanup, fullscreen container movement, modal dialog movement, closed shadow root support, canvas fallback, fullscreen-video fallback, and disable/re-enable restoration.
- Popup loading, saving, normalization, save-failure rollback, and storage failure for seek, frame, and enabled settings.
- Manifest V3 shape, permissions, content-script order, referenced files, and popup markup.

### Manual test plan

1. Start a local server from the project root:

   ```bash
   python -m http.server 8000
   ```

   Open `http://localhost:8000/demo/`. Alternatively, run `npx serve .` and open the printed URL followed by `/demo/`.

2. Load the extension unpacked as described above and reload the demo tab.

3. **Five-button bar:** The main video should show the extension bar at the bottom, with Undo/Rewind, Skip back, Play/Pause, Skip forward, and Redo/Forward. Native video controls should be hidden. Click the Play/Pause button and verify the icon/label switches and the page's "Playing/Paused" pill updates.

4. **Undo/Redo and J/L while playing:** Click Undo/Rewind and Redo/Forward; the video should jump by 5 seconds and the time readout should update. While the video is playing, press `J`/`L` and verify the same 5-second backward/forward seeks. Change the seek interval selector in the control bar to `1s`, `3s`, `5s`, and `10s` and verify the Undo/Redo labels and `J`/`L` seek distance update immediately.

5. **Frame stepping:** Pause the video. Use the bar's Skip back/Skip forward buttons, the keyboard `←`/`→` keys (when no event panel is present), or `J`/`L` with the frame step set to `1 frame`. The video should move by one frame at a time. While playing, `←`/`→` should pause first and then step; `J`/`L` should seek instead of stepping. Change the frame step using the selector in the control bar (next to the five buttons) and in the popup to `5`, `10`, `15`, and `30` frames; verify the bar selector, bar button labels, popup shortcut details, and step size stay in sync.

5b. **Event panel navigation:** Open `http://localhost:8000/demo/events.html` (or a page with its own event panel) and press `←`/`→`. Each demo row has a left play icon and a right play button next to Edit and Delete, matching the target site's event rows. The extension should click the previous/next right-side play button and the video should jump to that event's timestamp; the click log should show the right play button, not the left icon, Edit, or Delete. The current event row should be visibly highlighted, and the top-left stack should show the previous, present, and next action tags with the present tag highlighted only at its timestamp and the previous/next tags blurred. Play through an upcoming tag and verify it slides from the next position into the present position when its timestamp is reached, then slides into the previous position once the tag's second has passed, leaving the present row clear for the following tag. Verify navigation follows the video's current timestamp: seek the video far away from the last clicked row and press `←`/`→` to confirm it jumps to the nearest previous/next event relative to the new timestamp rather than continuing from the old row. At the first event, the arrow key should not step frames. At the last loaded event, if a `Load more events` button is present, pressing `→` should click it, wait for new rows, and jump to the first newly loaded event; otherwise the key should not step frames. On a page without event play buttons, `←`/`→` should still step frames. Change the frame, seek, or speed selector in the control bar, then press `←`/`→` without clicking the video and verify the arrows still navigate events rather than changing the focused selector. Open the event modal and press `←`/`→`; verify modal buttons such as Duel or Passes are not treated as event rows. If the site's `Jump to frame` button seeks to a different time than the displayed row timestamp, verify the arrows still advance to the next row and the action stack keeps the displayed timestamp. Verify `Follow video` and `Pop out event tray` are not treated as event rows. Press `I` on the selected row and verify its Edit button opens the edit interface; pressing `I` while typing in an input should type the letter instead. Press `D` on the selected row and verify its Delete button removes that specific action tag; pressing `D` while typing in an input should type the letter instead. Open the New event or Edit event form, click the green field-position pitch, and verify **Save event** is clicked automatically once it becomes enabled. Select multiple options (for example Passes and Interceptions) and verify the same auto-save still works when the button label becomes plural or numbered. While the form is open, verify the gameplay is visible through the slightly dark modal background and the backdrop is no longer blurred. Click **Duel** and verify **Ground** becomes selected automatically; then click **Aerial** and verify it can still be selected. Click **Duel** again and verify it resets to **Ground**. Click **Corner** and verify **Passes** becomes selected automatically; click **Throw In** and verify **Passes** is selected as well.

6. **Popup persistence:** Open the popup. Confirm the seek dropdown shows `5 seconds` and the frame dropdown shows `1 frame`. Change the seek interval to `1 second`; the shortcut details and help text should update. Without reloading the page, play the video and press `J`/`L` to verify 1-second jumps. Change the seek interval to `3 seconds` and verify 3-second jumps and that the bar's seek selector shows `3s`. Change the frame step to `15 frames`; the bar's Skip back/Skip forward labels and popup shortcut details should update without a reload. Change the playback speed to `1.25x` and verify the video plays faster and the bar's speed selector shows `1.25x`; change it back to `1x` and verify normal speed returns. Change the seek interval to `10 seconds` and verify 10-second jumps while playing.

7. **On/Off toggle:** Open the popup and switch the header toggle to **Off**. The bar should disappear, native video controls should return, and `J`/`K`/`L` should no longer affect the video. Switch it back to **On**; the bar should return, native controls should be hidden again, and shortcuts should work. Close and reopen the popup to confirm the setting persists.

8. **Persistence across restarts:** Close and reopen the popup; it should still show the last selections. Restart Chrome and check again.

9. **Typing guard:** Type `j`, `k`, and `l` in the text input, textarea, and contenteditable field on the demo page. The characters should appear and the video should not seek or toggle. Press `←`/`→` in those fields; the caret should move and the video should not step frames.

10. **Site shortcut conflict:** Press `J`/`K`/`L` outside the text fields while the video is present. The "Page-level J/K/L shortcuts handled" counter should stay at `0`, because the extension stops the event before the page's capture-phase handler.

11. **Iframe:** The iframe video should get its own five-button bar. Click inside the iframe, use the bar buttons, then press `J`/`K`/`L`. The iframe video should respond and its own status line should update.

12. **No video:** Open `http://localhost:8000/demo/no-video.html`. No control bar should appear. Press `J`/`K`/`L` outside the input; the page-level counter should increase (the extension does nothing when no video is present). Check the DevTools console for errors; there should be none.

13. **Fullscreen:** On the demo page, click **Fullscreen container**; the bar should move into the fullscreen card and remain usable. Exit fullscreen, then click **Fullscreen video**; native controls should appear as a fallback because the overlay cannot render inside the `<video>` element itself. Exit fullscreen and confirm the extension bar returns and native controls are hidden again.

14. **Original controls replacement:** On a site with its own custom player controls (or the demo's "Custom player controls" card), the extension should hide the original Undo/Skip back/Play/Skip forward/Redo buttons and show its five buttons in the same spot. Other original controls such as timecode, volume, and fullscreen should remain visible. Turn the extension **Off** in the popup and confirm the original buttons return; turn it back **On** and confirm they are replaced again.

15. **Cross-origin iframe (optional):** On a page with a cross-origin embedded video (for example, a YouTube embed), click inside the iframe first so keyboard focus is in the frame, then press `J`/`K`/`L`. The content script runs in each frame where permissions allow; a parent page cannot reach a cross-origin child document directly.

16. **Play/pause interruption check:** Click the Play/Pause button twice quickly, and step frames while the video is loading. The DevTools Console should not show "The play() request was interrupted by a call to pause()."
17. **Console check:** Open DevTools → Console on the demo page and exercise the shortcuts and bar buttons. No extension errors should appear.
18. **Pan/drag mode:** Press `P`; the cursor over the video should become a grab hand. Click and drag the video; it should move with the pointer while the control bar stays static and visible in its original position. Press `P` again to exit grab mode; the video must reset to its original position and the cursor should return to normal. Press `P` again to re-enter and confirm dragging starts from the original position. Double-click the video while in grab mode to reset its position without exiting. Confirm the control bar remains visible and does not move offscreen when the video is dragged to an edge.

### Quick check on any site

Open a page with an HTML5 video (YouTube, Vimeo, etc.), click the page once so it has focus, and press `K`, `J`, `L`. The five-button bar should appear over the video, or in place of the site's detected original control buttons. If a site uses a custom non-`<video>` player with no accessible video element or nearby visible canvas, the extension may not find a controllable video.

## Permissions and privacy

- **`storage`**: saves the selected seek interval, frame step, and enabled state in `chrome.storage.local`.
- **Content script on `<all_urls>`**: needed to detect `J`/`K`/`L`, add the control bar, and control `<video>` elements on any site. Chrome may show a "Read and change all your data on all websites" warning for this. The script inspects the DOM only to find videos and avoid editable fields; it does not collect or transmit page content, make network requests, or send data anywhere.
- **`chrome.dom.openOrClosedShadowRoot`**: used only inside the content script to locate videos inside open or closed shadow roots. It requires no additional permission.
- **`main-world.js`**: runs in the page's main world only to attach a rejection handler to `HTMLMediaElement.play()` promises; it does not read page data or make network requests.
- No `host_permissions`, no background service worker, no analytics, and no external services.

## Known limitations

- Controls standard HTML5 `<video>` elements. Canvas-based players that do not expose a `<video>` element or a nearby visible `<canvas>` may not be controllable; DRM-restricted players may also block control.
- Native controls are hidden on controlled videos. Site-specific custom controls are detected heuristically by accessible names/classes near the video. If a site's controls use icon-only buttons with no accessible names/classes, live in a separate shadow root/iframe outside the video's ancestor chain, or are canvas-rendered, the extension falls back to its bottom bar and cannot replace them. Only detected buttons are hidden; other original controls remain visible.
- If a site fullscreens the `<video>` element itself (rather than a container around it), the overlay cannot be rendered inside the video element; native controls are restored as a fallback until fullscreen exits.
- Frame stepping uses an estimated frame rate (`requestVideoFrameCallback`, fallback 30 fps, clamped 20–120 fps). Variable-frame-rate or unusual videos may step approximately rather than exactly.
- Pan mode moves the `<video>` element with CSS `translate`; if a player ancestor uses `overflow: hidden`, the dragged video may be clipped by that container. Canvas-rendered players without a visible `<video>` may not pan.
- Cross-origin iframes require keyboard focus to be inside the frame (click the iframe first). This is a browser security boundary; the extension injects into frames where permissions allow, but a parent frame cannot access a cross-origin child's DOM.
- Event-panel navigation is heuristic: event play buttons must be `button`, `a`, or `[role="button"]` elements in the light DOM, and the panel/buttons must expose event/chapter/timestamp/play markers or timestamps. If a site uses icon-only buttons with no accessible names/classes/timestamps, or renders the panel in a shadow root/iframe, the extension falls back to frame stepping.
- Live streams may not support seeking; errors are caught silently.
- Browser-reserved shortcuts with Ctrl/Cmd/Alt are intentionally not intercepted.
- Multiple videos on one page each get their own bar, while `J`/`K`/`L` use active-video selection; there is no manual player picker yet.
- Toolbar icons are omitted so the unpacked extension loads without binary assets; Chrome supplies a generic icon.

## Future enhancements (not in this MVP)

- Customizable key mappings.
- Explicit multi-player picker.
- Website-specific shortcut profiles and explicit control-bar selectors for sites whose original controls cannot be detected heuristically.
- Custom actions for the Undo/Redo buttons.
- Manual frame-rate override for unusual videos.
