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

$("btn-keyboard").addEventListener("click", () => {
  setMenu(false);
  // Ruffle opens its own keyboard when a game text field gets focus; this
  // forces it open for screens that read keys without a focused field.
  const vk = player && player.shadowRoot && player.shadowRoot.getElementById("virtual-keyboard");
  if (vk) vk.focus({ preventScroll: true });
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
