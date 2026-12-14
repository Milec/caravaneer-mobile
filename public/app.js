"use strict";

// Ruffle keys Flash save games (SharedObjects, kept in localStorage) by the
// SWF's URL, so the game is always loaded from this one URL.
const GAME_URL = new URL("game/caravaneer.swf", document.baseURI).href;

const $ = (id) => document.getElementById(id);
const stage = $("stage");
let player = null;

window.RufflePlayer = window.RufflePlayer || {};
window.RufflePlayer.config = {
  publicPath: new URL("ruffle/", document.baseURI).href,
  polyfills: false,
  autoplay: "on",
  unmuteOverlay: "hidden",
  splashScreen: false,
  letterbox: "on",
  contextMenu: "rightClickOnly",
  showSwfDownload: false,
  openUrlMode: "confirm",
  allowScriptAccess: false,
  quality: "high",
  logLevel: "error",
};

function showPanel(id) {
  for (const p of ["loading", "error"]) $(p).hidden = p !== id;
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
  } catch (e) {
    console.warn("Service worker unavailable:", e);
  }
}

// Download the SWF with a progress bar. The service worker keeps the result,
// so Ruffle's own request (and every later launch) is served from the cache.
async function prefetchGame() {
  const bar = $("progress");
  const res = await fetch(GAME_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get("Content-Length")) || 0;
  if (!res.body || !total) {
    await res.arrayBuffer();
    return;
  }
  const reader = res.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    bar.value = Math.min(99, (received / total) * 100);
  }
}

async function startGame() {
  showPanel("loading");
  $("progress").removeAttribute("value");
  try {
    await prefetchGame();
    $("progress").removeAttribute("value"); // starting the emulator
    player = window.RufflePlayer.newest().createPlayer();
    stage.replaceChildren(player);
    setUpKeyboard(player);
    setUpTouch(player);
    await player.ruffle().load({ url: GAME_URL });
  } catch (e) {
    console.error(e);
    stage.replaceChildren();
    player = null;
    showPanel("error");
    return;
  }
  $("loading").hidden = true;
  $("toolbar").hidden = false;
}

$("btn-retry").addEventListener("click", startGame);

// ---- Toolbar ----
const menuBtn = $("btn-menu");
function setMenu(open) {
  $("menu").hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
}
menuBtn.addEventListener("click", () => setMenu($("menu").hidden));
stage.addEventListener("pointerdown", () => setMenu(false));

function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
async function toggleFullscreen() {
  const el = document.documentElement;
  try {
    if (isFullscreen()) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      await (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: "hide" });
    }
  } catch (e) {
    console.warn("Fullscreen unavailable:", e);
  }
}
if (!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen) {
  $("btn-fullscreen").hidden = true;
}
$("btn-fullscreen").addEventListener("click", () => { setMenu(false); toggleFullscreen(); });
document.addEventListener("fullscreenchange", () => {
  $("btn-fullscreen").textContent = isFullscreen() ? "Exit fullscreen" : "Fullscreen";
});

// ---- Touch input ----
// Caravaneer checks what the pointer is over once per frame. A mouse rests on
// a building before it is clicked, but a finger arrives and presses at the
// same moment, so taps on the town's buildings (the shops, sheriff, ...) did
// nothing. When a finger touches the game, move the pointer there first and
// pass the press and release on a frame apart.
const HOVER_MS = 60; // a frame and a half of the game (25 frames per second)

function setUpTouch(el) {
  // Listen on Ruffle's canvas itself: "capture" listeners on the event's own
  // target run before Ruffle's, and the pointer leaving the canvas is only
  // reported to the canvas. Ruffle adds the canvas once the game is loading.
  const found = el.shadowRoot.querySelector("canvas");
  if (!found) {
    const watch = new MutationObserver(() => {
      if (!el.shadowRoot.querySelector("canvas")) return;
      watch.disconnect();
      setUpTouch(el);
    });
    watch.observe(el.shadowRoot, { childList: true, subtree: true });
    return;
  }
  const target = found;
  const copy = (type, e, extra = {}) => new PointerEvent(type, {
    clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
    pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary,
    button: e.button, buttons: e.buttons, pressure: e.pressure, width: e.width, height: e.height,
    ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
    bubbles: e.bubbles, composed: true, cancelable: e.cancelable, ...extra,
  });

  // Touch events are replayed one after another, each at least a frame after
  // the one before, so the game sees the finger arrive, press, then lift.
  const queue = [];
  let busy = false;
  const pump = () => {
    if (busy || !queue.length) return;
    const next = queue.shift();
    target.dispatchEvent(next);
    if (next.type === "pointermove" && !queue.length) return; // nothing to space out
    busy = true;
    setTimeout(() => { busy = false; pump(); }, HOVER_MS);
  };
  const touch = (e) => e.isTrusted && e.pointerType === "touch";

  target.addEventListener("pointerdown", (e) => {
    if (!touch(e)) return;
    e.stopImmediatePropagation();
    // Ruffle cancels the browser's own handling of a press; do the same, or
    // the browser follows the tap with mouse events and focus changes.
    e.preventDefault();
    queue.push(copy("pointermove", e, { button: -1, buttons: 0 }), copy("pointerdown", e));
    pump();
  }, true);

  for (const type of ["pointermove", "pointerup", "pointercancel"]) {
    target.addEventListener(type, (e) => {
      if (!touch(e)) return;
      e.stopImmediatePropagation();
      // Moves while the finger is up need no order; drop the ones that pile up.
      if (type === "pointermove" && queue.length && queue[queue.length - 1].type === "pointermove") queue.pop();
      queue.push(copy(type, e));
      pump();
    }, true);
  }
  // A lifted finger "leaves" the game at once, which would clear what it was
  // over before the game sees the release. A finger has no hover to clear.
  for (const type of ["pointerout", "pointerleave"]) {
    target.addEventListener(type, (e) => { if (touch(e)) e.stopImmediatePropagation(); }, true);
  }
}

// ---- On-screen keyboard ----
// Ruffle shows the phone's keyboard by focusing a hidden <input> when a game
// text field gets focus, and hides it by moving focus back to its container.
// On phones, lifting the finger after tapping a text field makes the browser
// move focus to the tapped element too, which closed the keyboard as soon as
// the tap ended. Keep the keyboard open until Ruffle itself closes it.
function keyboardParts() {
  const root = player && player.shadowRoot;
  return root ? { root, vk: root.getElementById("virtual-keyboard"), container: root.getElementById("container") } : {};
}

function keyboardOpen() {
  const { root, vk } = keyboardParts();
  return !!vk && root.activeElement === vk;
}

function setUpKeyboard(el) {
  const { root, vk, container } = keyboardParts();
  if (!vk || !container) return;

  // 16px stops iOS from zooming the page (and shifting the game) on focus.
  vk.style.fontSize = "16px";

  // Ruffle closes the keyboard by calling container.focus(); remember when it
  // does so that only those closes are honoured.
  let closing = false;
  const focusContainer = container.focus.bind(container);
  container.focus = (...args) => {
    closing = true;
    try { focusContainer(...args); } finally { closing = false; }
  };

  // Stop the browser's own "focus what was tapped" while the keyboard is up.
  el.addEventListener("mousedown", (e) => {
    if (root.activeElement === vk) e.preventDefault();
  }, true);

  // Ruffle empties the input after each character, so a phone's backspace
  // had nothing to delete and often sent no usable key. Keep one placeholder
  // character in it and translate edits into key presses ourselves.
  const PAD = " ";
  const resetInput = () => { vk.value = PAD; vk.setSelectionRange(1, 1); };
  const press = (key) => {
    for (const type of ["keydown", "keyup"]) {
      el.dispatchEvent(new KeyboardEvent(type, { key, code: key === "Backspace" ? "Backspace" : "", bubbles: true }));
    }
  };
  // iOS and hardware keyboards also send real key events, which reach the
  // game by themselves; only translate edits that came without one (Android).
  let realKey = false;
  vk.addEventListener("keydown", (e) => {
    realKey = e.isTrusted && e.key !== "Unidentified" && e.keyCode !== 229;
  });
  vk.addEventListener("keyup", () => { realKey = false; });
  vk.addEventListener("focus", resetInput);
  root.addEventListener("input", (e) => {
    if (e.target !== vk) return;
    e.stopImmediatePropagation(); // handled here instead of by Ruffle
    const value = vk.value;
    if (!realKey) {
      if (value.length < PAD.length || !value.startsWith(PAD)) press("Backspace");
      else for (const ch of value.slice(PAD.length)) press(ch);
    }
    resetInput();
  }, true);

  // If focus moves elsewhere inside the game for any other reason, take it back.
  vk.addEventListener("blur", (e) => {
    if (closing) return;
    const to = e.relatedTarget;
    if (to && (to === el || root.contains(to))) {
      // Focus can't be moved while the browser is still moving it.
      setTimeout(() => {
        if (root.activeElement !== vk && (root.activeElement === null || root.contains(root.activeElement))) {
          vk.focus({ preventScroll: true });
        }
      }, 0);
    }
  });
}

$("btn-keyboard").addEventListener("click", () => {
  setMenu(false);
  const { vk, container } = keyboardParts();
  if (!vk) return;
  if (keyboardOpen()) container.focus({ preventScroll: true });
  else vk.focus({ preventScroll: true });
});

// Menu buttons must not take focus, or opening the menu would close the keyboard.
$("toolbar").addEventListener("mousedown", (e) => e.preventDefault());

// Label the menu item for what tapping it will do.
menuBtn.addEventListener("click", () => {
  $("btn-keyboard").textContent = keyboardOpen() ? "Hide keyboard" : "Show keyboard";
});

$("btn-mute").addEventListener("click", () => {
  setMenu(false);
  if (!player) return;
  const api = player.ruffle();
  const muted = api.volume === 0;
  api.volume = muted ? 1 : 0;
  $("btn-mute").textContent = muted ? "Mute" : "Unmute";
});

// Keep the page itself from zooming under the game on mobile.
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });

// ---- Add to Home Screen guide ----
// Shown before the game when it is opened in a browser tab rather than as an
// installed app, until the player chooses to play in the browser.
const GUIDE_SEEN = "caravaneer.installGuideSeen";
let installPrompt = null;

function isInstalled() {
  return navigator.standalone === true ||
    ["fullscreen", "standalone", "minimal-ui"].some((m) => matchMedia(`(display-mode: ${m})`).matches);
}

function platform() {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

function showGuide() {
  const which = platform();
  for (const el of document.querySelectorAll("#install [data-platform]")) {
    el.hidden = el.dataset.platform !== which;
  }
  $("btn-install").hidden = !installPrompt;
  $("install").hidden = false;
}

function hideGuide() {
  $("install").hidden = true;
  try { localStorage.setItem(GUIDE_SEEN, "1"); } catch { /* storage unavailable */ }
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  if (!$("install").hidden) $("btn-install").hidden = false;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  $("btn-howto").hidden = true;
});

$("btn-install").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const { outcome } = await installPrompt.userChoice;
  installPrompt = null;
  $("btn-install").hidden = true;
  if (outcome === "accepted") hideGuide();
});

$("btn-howto").addEventListener("click", () => { setMenu(false); showGuide(); });
if (isInstalled()) $("btn-howto").hidden = true;

let gameStarted = false;
$("btn-skip").addEventListener("click", () => {
  hideGuide();
  if (!gameStarted) { gameStarted = true; startGame(); }
});

registerServiceWorker();
let seen = false;
try { seen = localStorage.getItem(GUIDE_SEEN) === "1"; } catch { /* storage unavailable */ }
if (!isInstalled() && !seen) {
  $("loading").hidden = true;
  showGuide();
} else {
  gameStarted = true;
  startGame();
}
