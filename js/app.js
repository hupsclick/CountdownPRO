(() => {
"use strict";
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const STORE = "countdownPro.v3";
const DAY = 86400000;

const st = {
  mode: "duration",        // "duration" | "clock"
  phase: "idle",           // idle | waiting | running | done
  paused: false,
  startTs: 0, endTs: 0, total: 1, pausedLeft: 0,
  warned: false, lastSec: -1
};

/* ---------- Hilfsfunktionen ---------- */
const fmt = t => `${pad(Math.floor(t / 3600))}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}`;
const clockStr = d => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const num = id => Math.max(0, parseInt($(id).value, 10) || 0);
const hms = p => [num(p + "h"), num(p + "m"), num(p + "s")];
const sod = a => a[0] * 3600 + a[1] * 60 + a[2];

function dayLabel(ts) {
  const n = new Date(), d = new Date(ts);
  const a = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((b - a) / DAY);
  if (diff === 0) return "heute";
  if (diff === 1) return "morgen";
  if (diff === -1) return "gestern";
  return d.toLocaleDateString("de-DE");
}
const stamp = ts => `${dayLabel(ts)} ${clockStr(new Date(ts))}`;

/* ---------- Zeitfenster (auch über Mitternacht) ---------- */
function atDay(base, offset, a) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, a[0], a[1], a[2]).getTime();
}
function computeWindow(nowTs) {
  const s = hms("ts"), e = hms("te");
  const ss = sod(s), es = sod(e);
  if (ss === es) return null;
  const overnight = es < ss;
  const base = new Date(nowTs);
  let next = null;
  for (let off = -1; off <= 1; off++) {
    const start = atDay(base, off, s);
    const end = atDay(base, off + (overnight ? 1 : 0), e);
    if (start <= nowTs && nowTs < end) return { start, end, active: true };
    if (start > nowTs && (!next || start < next.start)) next = { start, end, active: false };
  }
  return next;
}

/* ---------- Anzeige ---------- */
function setStatus(t) { $("status").textContent = t; }
function setClasses(c) {
  const t = $("timer");
  t.classList.remove("warn", "urgent", "waiting", "done");
  if (c) t.classList.add(c);
}
function setBadge(el, on) { el.classList.toggle("on", !!on); }
function setInfo(text, err) {
  const i = $("info");
  i.textContent = text || "";
  i.classList.toggle("error", !!err);
}
function lockUI(locked) {
  document.querySelectorAll(".seg,.tab,#startNow").forEach(el => el.disabled = locked);
}
function showButtons() {
  const armed = st.phase === "waiting" || st.phase === "running";
  $("start").style.display = armed ? "none" : "block";
  $("pause").style.display = (armed && st.mode === "duration") ? "block" : "none";
  lockUI(armed);
}
function previewInfo() {
  if (st.phase === "waiting" || st.phase === "running") return;
  if (st.mode !== "clock") { setInfo(""); return; }
  const ss = sod(hms("ts")), es = sod(hms("te"));
  if (ss === es) { setInfo("Start- und Endzeit dürfen nicht gleich sein", true); return; }
  const d = (es - ss + 86400) % 86400;
  const over = es < ss ? " · über Mitternacht" : "";
  setInfo(`Dauer: ${Math.floor(d / 3600)} Std ${pad(Math.floor((d % 3600) / 60))} Min ${pad(d % 60)} Sek${over}`);
}

/* ---------- Eingabefelder ---------- */
function clampField(el) {
  const mx = parseInt(el.dataset.max, 10);
  let v = parseInt(el.value.replace(/\D/g, ""), 10);
  if (isNaN(v)) v = 0;
  el.value = pad(Math.min(v, mx));
}
function save() {
  const o = { mode: st.mode };
  document.querySelectorAll(".seg").forEach(el => o[el.id] = el.value);
  try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {}
}
function load() {
  try {
    const o = JSON.parse(localStorage.getItem(STORE) || "{}");
    document.querySelectorAll(".seg").forEach(el => { if (o[el.id] != null) el.value = o[el.id]; });
    if (o.mode === "clock" || o.mode === "duration") st.mode = o.mode;
  } catch (e) {}
  document.querySelectorAll(".seg").forEach(clampField);
}
function setMode(m) {
  if (st.phase === "waiting" || st.phase === "running") return;
  st.mode = m;
  $("tabDuration").classList.toggle("active", m === "duration");
  $("tabClock").classList.toggle("active", m === "clock");
  $("tabDuration").setAttribute("aria-selected", m === "duration");
  $("tabClock").setAttribute("aria-selected", m === "clock");
  $("panelDuration").hidden = m !== "duration";
  $("panelClock").hidden = m !== "clock";
  previewInfo();
  save();
}

/* ---------- Ton ---------- */
let audioBroken = false, actx = null;
const audio = $("warnSound");
audio.addEventListener("error", () => { audioBroken = true; });
function unlockAudio() {
  try {
    audio.muted = true;
    const p = audio.play();
    if (p && p.then) p.then(() => { audio.pause(); audio.currentTime = 0; audio.muted = false; })
                     .catch(() => { audio.muted = false; });
  } catch (e) { audio.muted = false; }
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
  } catch (e) {}
}
function beep(high) {
  try {
    if (!actx) return;
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = high ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.5, actx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.25);
    o.connect(g); g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + 0.3);
  } catch (e) {}
}
function playWarning() {
  if (audioBroken) return;           // Ersatz-Pieptöne laufen in tick()
  audio.muted = false;
  audio.currentTime = 0;
  const p = audio.play();
  if (p && p.catch) p.catch(() => { audioBroken = true; beep(false); });
}
function stopSound() { try { audio.pause(); audio.currentTime = 0; } catch (e) {} }

/* ---------- Display wach halten (Standby verhindern) ---------- */
let wl = null, fbVideo = null, fbTimer = null;
const armed = () => st.phase === "waiting" || st.phase === "running";
function updateWakeBadge() { setBadge($("wakeBadge"), wl || fbVideo); }
function startFallback() {
  if (fbVideo) return;
  try {
    const c = document.createElement("canvas"); c.width = c.height = 16;
    if (!c.captureStream) return;
    const ctx = c.getContext("2d"); let t = 0;
    const draw = () => { ctx.fillStyle = (t++ % 2) ? "#010101" : "#000"; ctx.fillRect(0, 0, 16, 16); };
    draw(); fbTimer = setInterval(draw, 500);
    const v = document.createElement("video");
    v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); v.muted = true; v.loop = true;
    v.srcObject = c.captureStream(2);
    v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.02;pointer-events:none;z-index:-1";
    document.body.appendChild(v);
    v.play().catch(() => {});
    fbVideo = v;
  } catch (e) {}
  updateWakeBadge();
}
async function acquireWake() {
  if (!armed()) return;
  if ("wakeLock" in navigator) {
    try {
      if (!wl) {
        wl = await navigator.wakeLock.request("screen");
        wl.addEventListener("release", () => { wl = null; updateWakeBadge(); });
      }
      updateWakeBadge();
      return;
    } catch (e) { wl = null; }
  }
  startFallback();
}
function releaseWake() {
  if (wl) { wl.release().catch(() => {}); wl = null; }
  if (fbVideo) { fbVideo.pause(); fbVideo.srcObject = null; fbVideo.remove(); fbVideo = null; }
  if (fbTimer) { clearInterval(fbTimer); fbTimer = null; }
  updateWakeBadge();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") { acquireWake(); tick(); }
});

/* ---------- Ablauf ---------- */
function begin(now, endTs, startTs) {
  st.phase = "running";
  st.startTs = startTs; st.endTs = endTs;
  st.total = Math.max(1, (endTs - startTs) / 1000);
  st.warned = false; st.lastSec = -1;
  setStatus("LÄUFT");
  $("label").textContent = st.mode === "clock" ? "RESTZEIT BIS ENDE" : "";
  setClasses(null);
}
function start() {
  if (armed()) return;
  unlockAudio();
  const now = Date.now();
  st.paused = false;
  if (st.mode === "duration") {
    const total = num("h") * 3600 + num("m") * 60 + num("s");
    if (total <= 0) { setInfo("Bitte eine Dauer größer 0 eingeben", true); return; }
    begin(now, now + total * 1000, now);
    setInfo("");
  } else {
    const w = computeWindow(now);
    if (!w) { setInfo("Start- und Endzeit dürfen nicht gleich sein", true); return; }
    st.endTs = w.end; st.startTs = w.start;
    st.total = (w.end - w.start) / 1000;
    if (w.active) {
      begin(now, w.end, w.start);
    } else {
      st.phase = "waiting"; st.warned = false; st.lastSec = -1;
      setStatus("WARTET AUF START");
      $("label").textContent = "BEGINN IN";
      setClasses("waiting");
      $("bar").style.transform = "scaleX(0)";
    }
    setInfo(`Start ${stamp(w.start)} · Ende ${stamp(w.end)}`);
  }
  $("pause").textContent = "PAUSE";
  showButtons();
  acquireWake();
  save();
  tick();
}
function pause() {
  if (st.mode !== "duration" || st.phase !== "running") return;
  const now = Date.now();
  if (!st.paused) {
    st.paused = true;
    st.pausedLeft = Math.max(0, st.endTs - now);
    audio.pause();
    setStatus("PAUSE"); $("pause").textContent = "FORTSETZEN";
  } else {
    st.paused = false;
    st.endTs = now + st.pausedLeft;
    setStatus("LÄUFT"); $("pause").textContent = "PAUSE";
    if (st.warned && !audioBroken && audio.currentTime > 0) audio.play().catch(() => {});
    tick();
  }
}
function reset() {
  st.phase = "idle"; st.paused = false; st.lastSec = -1; st.warned = false;
  stopSound(); releaseWake();
  setClasses(null);
  $("time").textContent = "00:00:00";
  $("bar").style.transform = "scaleX(0)";
  $("label").textContent = "";
  setStatus("BEREIT");
  $("pause").textContent = "PAUSE";
  showButtons();
  previewInfo();
}
function finish() {
  st.phase = "done";
  $("time").textContent = "00:00:00";
  $("bar").style.transform = "scaleX(0)";
  $("label").textContent = "";
  setClasses("done");
  setStatus("ABGELAUFEN");
  releaseWake();
  showButtons();
}

function tick() {
  const now = Date.now();
  $("clock").textContent = "JETZT " + clockStr(new Date(now));
  if (st.phase === "waiting") {
    if (now >= st.startTs) { begin(now, st.endTs, st.startTs); }
    else {
      const sec = Math.ceil((st.startTs - now) / 1000);
      if (sec !== st.lastSec) { $("time").textContent = fmt(sec); st.lastSec = sec; }
      return;
    }
  }
  if (st.phase !== "running" || st.paused) return;
  const left = Math.max(0, (st.endTs - now) / 1000);
  const sec = Math.ceil(left);
  $("bar").style.transform = `scaleX(${Math.min(1, left / st.total)})`;
  if (sec !== st.lastSec) {
    $("time").textContent = fmt(sec);
    setClasses(sec <= 10 && sec > 0 ? "urgent" : (sec <= 60 && sec > 10 ? "warn" : null));
    if (sec <= 10 && sec > 0) {
      if (!st.warned) { st.warned = true; playWarning(); }
      if (audioBroken) beep(sec === 1);
    }
    st.lastSec = sec;
  }
  if (left <= 0) finish();
}

/* ---------- Events ---------- */
$("start").addEventListener("click", start);
$("pause").addEventListener("click", pause);
$("reset").addEventListener("click", reset);
$("tabDuration").addEventListener("click", () => setMode("duration"));
$("tabClock").addEventListener("click", () => setMode("clock"));
$("startNow").addEventListener("click", () => {
  const d = new Date();
  $("tsh").value = pad(d.getHours()); $("tsm").value = pad(d.getMinutes()); $("tss").value = pad(d.getSeconds());
  previewInfo(); save();
});
document.querySelectorAll(".seg").forEach(el => {
  el.addEventListener("focus", () => setTimeout(() => el.select(), 0));
  el.addEventListener("input", () => {
    el.value = el.value.replace(/\D/g, "").slice(0, 2);
    // Nach zwei Ziffern automatisch zum nächsten Feld springen
    if (el.value.length === 2) {
      clampField(el);
      const all = [...document.querySelectorAll(".seg:not(:disabled)")].filter(x => x.offsetParent);
      const nx = all[all.indexOf(el) + 1];
      if (nx && el.id.startsWith("t")) nx.focus();
    }
    previewInfo(); save();
  });
  el.addEventListener("blur", () => { clampField(el); previewInfo(); save(); });
  el.addEventListener("keydown", e => { if (e.key === "Enter") { el.blur(); start(); } });
});
window.addEventListener("keydown", e => {
  if (e.target && e.target.tagName === "INPUT") return;
  if (e.code === "Space") {
    e.preventDefault();
    if (!armed()) start(); else pause();
  }
  if (e.code === "KeyR") reset();
});

/* Coffee Modal */
const coffeeHUD = document.getElementById("coffeeHUD");
const coffeeModal = document.getElementById("coffeeModal");
const coffeeClose = document.getElementById("coffeeClose");
function openCoffeeModal() {
  coffeeModal.classList.add("is-open");
  coffeeModal.setAttribute("aria-hidden", "false");
  coffeeClose.focus();
}
function closeCoffeeModal() {
  coffeeModal.classList.remove("is-open");
  coffeeModal.setAttribute("aria-hidden", "true");
  coffeeHUD.focus();
}
coffeeHUD.addEventListener("click", openCoffeeModal);
coffeeClose.addEventListener("click", closeCoffeeModal);
coffeeModal.addEventListener("click", event => {
  if (event.target === coffeeModal) {
    closeCoffeeModal();
  }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && coffeeModal.classList.contains("is-open")) {
    closeCoffeeModal();
  }
});



/* ---------- Start ---------- */
load();
setMode(st.mode);
showButtons();
previewInfo();
setInterval(tick, 200);
tick();

/* Service Worker (PWA) */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(err => console.log("SW Fehler:", err));
  });
}
})();
