"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { projectRoot } = require("./helpers/fake-dom.js");

const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));

test("manifest is a minimal Manifest V3 extension", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "Custom Video Controls");
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.background, undefined);
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal(manifest.action.default_title, "Custom Video Controls");
});

test("content scripts run in all frames at document_start with shared settings first", () => {
  assert.equal(Array.isArray(manifest.content_scripts), true);
  assert.equal(manifest.content_scripts.length, 2);

  const [mainWorldScript, script] = manifest.content_scripts;
  assert.deepEqual(mainWorldScript.matches, ["<all_urls>"]);
  assert.deepEqual(mainWorldScript.js, ["main-world.js"]);
  assert.equal(mainWorldScript.run_at, "document_start");
  assert.equal(mainWorldScript.all_frames, true);
  assert.equal(mainWorldScript.match_about_blank, true);
  assert.equal(mainWorldScript.match_origin_as_fallback, true);
  assert.equal(mainWorldScript.world, "MAIN");

  assert.deepEqual(script.matches, ["<all_urls>"]);
  assert.deepEqual(script.js, ["settings.js", "content.js", "overlay.js"]);
  assert.deepEqual(script.css, ["content.css"]);
  assert.equal(script.run_at, "document_start");
  assert.equal(script.all_frames, true);
  assert.equal(script.match_about_blank, true);
  assert.equal(script.match_origin_as_fallback, true);
});

test("all files referenced by the manifest exist", () => {
  const referenced = new Set([
    ...manifest.content_scripts.flatMap((script) => [...(script.js || []), ...(script.css || [])]),
    manifest.action.default_popup,
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action.default_icon || {}),
  ]);

  for (const file of referenced) {
    assert.equal(fs.existsSync(path.join(projectRoot, file)), true, `missing ${file}`);
  }
});

test("popup uses external scripts and styles only", () => {
  const html = fs.readFileSync(path.join(projectRoot, "popup.html"), "utf8");

  assert.match(html, /<title>Custom Video Controls<\/title>/);
  assert.match(html, /<link rel="stylesheet" href="popup\.css">/);
  assert.match(html, /<script src="settings\.js"><\/script>/);
  assert.match(html, /<script src="popup\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.match(html, /<option value="1">1 second<\/option>/);
  assert.match(html, /<option value="3">3 seconds<\/option>/);
  assert.match(html, /<option value="5" selected>5 seconds<\/option>/);
  assert.match(html, /<option value="10">10 seconds<\/option>/);
  assert.match(html, /<option value="1" selected>1 frame<\/option>/);
  assert.match(html, /<option value="5">5 frames<\/option>/);
  assert.match(html, /<option value="10">10 frames<\/option>/);
  assert.match(html, /<option value="15">15 frames<\/option>/);
  assert.match(html, /<option value="30">30 frames<\/option>/);
  assert.match(html, /id="playback-rate"/);
  assert.match(html, /<option value="1" selected>1x<\/option>/);
  assert.match(html, /<option value="1\.1">1\.1x<\/option>/);
  assert.match(html, /<option value="1\.15">1\.15x<\/option>/);
  assert.match(html, /<option value="1\.2">1\.2x<\/option>/);
  assert.match(html, /<option value="1\.25">1\.25x<\/option>/);
  assert.match(html, /<kbd>J<\/kbd>/);
  assert.match(html, /<kbd>K<\/kbd>/);
  assert.match(html, /<kbd>L<\/kbd>/);
  assert.match(html, /<kbd>P<\/kbd>/);
  assert.match(html, /<kbd>←<\/kbd>/);
  assert.match(html, /<kbd>→<\/kbd>/);
  assert.match(html, /id="enabled-toggle"/);
  assert.match(html, /role="switch"/);
  assert.match(html, /Frame navigation buttons appear on the video control bar/);

  for (const file of ["popup.css", "settings.js", "popup.js", "content.css", "overlay.js", "main-world.js"]) {
    assert.equal(fs.existsSync(path.join(projectRoot, file)), true, `missing ${file}`);
  }
});

test("event modal background is translucent so gameplay stays visible", () => {
  const css = fs.readFileSync(path.join(projectRoot, "content.css"), "utf8");

  assert.match(css, /div\.dark\[class\*="w-\[min\("\]/);
  assert.match(css, /background-color: rgba\(10, 10, 10, 0\.55\) !important/);
  assert.match(css, /div\.fixed\.inset-0\[class\*="z-\[60\]"\]\[class\*="backdrop-blur-sm"\]/);
  assert.match(css, /background-color: rgba\(0, 0, 0, 0\.15\) !important/);
  assert.match(css, /backdrop-filter: none !important/);
});

test("package test script covers the test suite", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));

  assert.match(pkg.scripts.test, /node --test/);
  assert.match(pkg.scripts.test, /tests\/settings\.test\.js/);
  assert.match(pkg.scripts.test, /tests\/content\.test\.js/);
  assert.match(pkg.scripts.test, /tests\/popup\.test\.js/);
  assert.match(pkg.scripts.test, /tests\/overlay\.test\.js/);
  assert.match(pkg.scripts.test, /tests\/main-world\.test\.js/);
  assert.match(pkg.scripts.test, /tests\/manifest\.test\.js/);
});
