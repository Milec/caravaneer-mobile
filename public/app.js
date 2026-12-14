"use strict";

// The game is always loaded from this URL. Keeping one URL means Ruffle stores
// saves (Flash SharedObjects, kept in localStorage) under the same key whether
// the SWF was bundled with the site or picked from the device.
const GAME_URL = new URL("game/caravaneer.swf", document.baseURI).href;
const USER_CACHE = "caravaneer-user-game";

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

function show(id) {
  for (const p of ["setup", "loading"]) $(p).hidden = p !== id;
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

// Returns "url" when GAME_URL can be fetched (bundled, cached, or stored by the
// service worker), the SWF bytes when only the page can read them, or null.
async function locateGame() {
  if ("caches" in window) {
    const userCopy = await (await caches.open(USER_CACHE)).match(GAME_URL);
    if (userCopy) {
      if (navigator.serviceWorker && navigator.serviceWorker.controller) return "url";
      return await userCopy.arrayBuffer();
    }
    if (await caches.match(GAME_URL)) return "url";
  }
  try {
    const r = await fetch(GAME_URL, { method: "HEAD", cache: "no-store" });
    if (r.ok) return "url";
  } catch { /* offline */ }
  return null;
}

async function startGame() {
  show("loading");
  const source = await locateGame();
  if (!source) {
    show("setup");
    return;
  }
  const ruffle = window.RufflePlayer.newest();
  player = ruffle.createPlayer();
  stage.replaceChildren(player);
  const api = player.ruffle ? player.ruffle() : player;
  const options = source === "url"
    ? { url: GAME_URL }
    : { data: source, swfFileName: "caravaneer.swf" };
  try {
    await api.load(options);
  } catch (e) {
    console.error(e);
    $("setup-error").textContent = "The game could not be started. Try choosing the file again.";
    stage.replaceChildren();
    player = null;
    show("setup");
    return;
  }
  $("loading").hidden = true;
  $("toolbar").hidden = false;
  document.body.classList.add("playing");
}

async function storeGameFile(file) {
  const bytes = await file.arrayBuffer();
  const sig = String.fromCharCode(...new Uint8Array(bytes.slice(0, 3)));
  if (!["FWS", "CWS", "ZWS"].includes(sig)) {
    throw new Error("That file is not a Flash SWF.");
  }
  if (!("caches" in window)) return bytes;
  const cache = await caches.open(USER_CACHE);
  await cache.put(GAME_URL, new Response(bytes, {
    headers: { "Content-Type": "application/x-shockwave-flash", "Content-Length": String(bytes.byteLength) },
  }));
  return bytes;
}

$("file-input").addEventListener("change", async (ev) => {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = "";
  if (!file) return;
  $("setup-error").textContent = "";
  try {
    await storeGameFile(file);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    location.reload();
  } catch (e) {
    $("setup-error").textContent = e.message || String(e);
  }
});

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
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock("landscape").catch(() => {});
    }
  } catch (e) {
    console.warn("Fullscreen unavailable:", e);
  }
}
$("btn-fullscreen").addEventListener("click", () => { setMenu(false); toggleFullscreen(); });
if (!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen) {
  $("btn-fullscreen").hidden = true;
}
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
  if (!player) return;
  const api = player.ruffle ? player.ruffle() : player;
  const muted = api.volume === 0;
  api.volume = muted ? 1 : 0;
  $("btn-mute").textContent = muted ? "Mute" : "Unmute";
  setMenu(false);
});

$("btn-replace").addEventListener("click", () => {
  setMenu(false);
  if (confirm("Choose a different caravaneer.swf? Your saved games are kept.")) $("file-input").click();
});

$("rotate-dismiss").addEventListener("click", () => document.body.classList.add("portrait-ok"));

// Keep the page itself from scrolling or zooming under the game on mobile.
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault(), { passive: false });

registerServiceWorker().finally(startGame);
