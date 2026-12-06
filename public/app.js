import { DAILY_SIZE, SIZES, dailyKey, dailySeed } from "./core.js";
import { autoX, newGame, redo, reset, serialize, takeSavedGame, undo, useHint, putCat, removeCat, toggleX, CAT, MARK } from "./state.js";
import { capitalize, clampRange, dailyStreak, formatTime, load, recordStart, recordWin, reloadOnce, save, sizeForLevel } from "./stats.js";

const $ = (id) => document.getElementById(id);
const data = load(window.localStorage);
let game = null;
let mode = data.current === "libre" ? "libre" : "diario";
let lastMsg = "";
let focus = null;
let cellEls = [];
let wait = null;
const TAP_MS = 280;

const GOOD = ["¡Miau!", "Así se hace", "Buen ojo", "Justo ahí", "Prolijo", "¡Qué olfato!", "Perfecto", "Eso, eso", "Dulce", "Michi feliz"];
const BAD = ["Fallaste, ahí no va", "Uy, ahí no iba", "Casi, pero ahí no"];
const STREAKS = { 3: "Racha de 3", 5: "Racha de 5, ¡en llamas!", 8: "Racha de 8, ¡imparable!" };
const HOW = "Un toque marca X, un doble toque pone el gato.";

// ---------- sound (off with the toggle, never on its own before a tap) ----------
let actx = null;
function tone(freq, dur, type = "sine", gain = 0.05, at = 0) {
  if (!data.settings.sound) return;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    const o = actx.createOscillator();
    const g = actx.createGain();
    const t = actx.currentTime + at;
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {
    /* no audio, no problem */
  }
}
const sfx = {
  cat: (streak) => tone(520 * 2 ** (Math.min(streak - 1, 7) / 12), 0.14),
  bad: () => (tone(190, 0.2, "triangle", 0.07), tone(150, 0.25, "triangle", 0.06, 0.1)),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, "sine", 0.06, i * 0.12)),
};

// ---------- persistence ----------
function persist() {
  if (game) data.games[game.key] = serialize(game);
  data.current = mode;
  save(window.localStorage, data);
}

function modeKey(m) {
  return m === "diario" ? `diario-${dailyKey()}` : "libre";
}

function nextLibreSize() {
  const [lo, hi] = clampRange(data.settings.sizeMin, data.settings.sizeMax);
  return sizeForLevel(lo, hi, data.stats.level, data.stats.won);
}

function startMode(m, fresh = false) {
  flushWait(false);
  mode = m === "diario" ? "diario" : "libre";
  const key = modeKey(mode);
  const saved = fresh ? null : takeSavedGame(data.games, key);
  if (mode === "diario") {
    game = saved || newGame(DAILY_SIZE, dailySeed(dailyKey()), { kind: "diario", key });
    if (!saved) recordStart(data.stats);
  } else if (saved && !saved.won) {
    game = saved;
  } else {
    game = newGame(nextLibreSize(), (Date.now() ^ Math.floor(Math.random() * 2 ** 31)) >>> 0, { kind: "libre", key });
    recordStart(data.stats);
  }
  focus = null;
  buildBoard();
  persist();
  say(game.won && mode === "diario" ? "Ya resolviste el de hoy. Mañana hay otro." : "");
  paint();
  renderModes();
}

// ---------- rendering ----------
function renderModes() {
  const today = dailyKey();
  const el = $("modes");
  el.innerHTML = "";
  const mk = (m, label, small, done) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mode";
    b.setAttribute("aria-pressed", String(mode === m));
    b.innerHTML = `${label}${small ? `<small> ${small}</small>` : ""}${done ? '<span class="dot" title="Resuelto"></span>' : ""}`;
    b.onclick = () => mode !== m && startMode(m);
    el.append(b);
  };
  const st = dailyStreak(data.stats.daily, today);
  mk("diario", "Hoy", st > 0 ? `${st} 🔥` : "", !!data.stats.daily[today]);
  mk("libre", "Jugar", `${game && mode === "libre" ? `${game.puzzle.size}×${game.puzzle.size}` : ""}`.trim(), false);
}

function buildBoard() {
  const n = game.puzzle.size;
  const b = $("board");
  b.style.setProperty("--n", n);
  b.innerHTML = "";
  b.classList.remove("won");
  cellEls = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const g = game.puzzle.regions;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "cell";
      el.setAttribute("role", "gridcell");
      el.style.setProperty("--c", `var(--r${g[r][c] % 9})`);
      if (r === 0 || g[r - 1][c] !== g[r][c]) el.classList.add("bt");
      if (c === 0 || g[r][c - 1] !== g[r][c]) el.classList.add("bl");
      if (r === n - 1 || g[r + 1][c] !== g[r][c]) el.classList.add("bb");
      if (c === n - 1 || g[r][c + 1] !== g[r][c]) el.classList.add("br");
      el.addEventListener("pointerup", (e) => onPointer(e, r, c));
      el.addEventListener("dblclick", (e) => e.preventDefault());
      el.addEventListener("contextmenu", (e) => e.preventDefault());
      el.onkeydown = (e) => onKey(e, r, c);
      b.append(el);
      cellEls.push(el);
    }
  }
}

function arrowNav(e, r, c) {
  const n = game.puzzle.size;
  const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (!d) return;
  const rr = r + d[0];
  const cc = c + d[1];
  if (rr < 0 || cc < 0 || rr >= n || cc >= n) return;
  e.preventDefault();
  cellEls[rr * n + cc].focus();
}

function onKey(e, r, c) {
  arrowNav(e, r, c);
  if (e.key === " " || e.key === "Spacebar") {
    e.preventDefault();
    flushWait(false);
    applyEvent(toggleX(game, r, c), r, c);
  } else if (e.key === "Enter") {
    e.preventDefault();
    flushWait(false);
    applyEvent(putCat(game, r, c, { autoX: data.settings.autoX }), r, c);
  }
}

function inFocus(r, c) {
  if (!focus) return false;
  const { kind, idx } = focus;
  return kind === "row" ? r === idx : kind === "col" ? c === idx : game.puzzle.regions[r][c] === idx;
}

function paint(fx = {}) {
  const n = game.puzzle.size;
  const names = ["vacío", "marca", "gato"];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const el = cellEls[r * n + c];
      const v = game.cells[r][c];
      const bad = game.mistake && game.mistake[0] === r && game.mistake[1] === c;
      const html = v === CAT ? '<svg class="cat" aria-hidden="true"><use href="#cat"/></svg>' : v === MARK ? '<span class="x" aria-hidden="true">×</span>' : "";
      if (el.innerHTML !== html) el.innerHTML = html;
      el.classList.toggle("bad", !!bad);
      el.classList.toggle("focus", inFocus(r, c));
      el.classList.toggle("target", !!(focus && focus.cell && focus.cell[0] === r && focus.cell[1] === c));
      el.classList.toggle("cat-on", !!(fx.pop && fx.pop[0] === r && fx.pop[1] === c));
      el.style.setProperty("--i", r + c);
      el.disabled = game.won;
      el.setAttribute("aria-label", `Fila ${r + 1}, columna ${c + 1}: ${bad ? "gato mal puesto" : names[v]}`);
      if (fx.shake && fx.shake[0] === r && fx.shake[1] === c) {
        el.classList.remove("bad");
        void el.offsetWidth;
        el.classList.add("bad");
      }
    }
  }
  $("board").classList.toggle("won", game.won);
  $("btn-new").hidden = mode === "diario";
  $("faults").textContent = `Errores ${game.mistakes}`;
  const s = $("streak");
  s.hidden = game.streak < 2;
  s.textContent = `Racha ×${game.streak}`;
  $("level").textContent = capitalize(data.stats.level);
  $("level").title = mode === "diario" ? `Nivel ${data.stats.level}. El diario es siempre 7×7.` : `${game.puzzle.size}×${game.puzzle.size}`;
  $("btn-undo").disabled = !game.past.length || game.won;
  $("btn-redo").disabled = !game.future.length || game.won;
  $("btn-hint").disabled = game.won;
  $("btn-autox").disabled = game.won || !!game.mistake;
  $("btn-reset").disabled = game.won;
  document.body.classList.toggle("no-helps", !data.settings.helps);
  tickTimer();
}

function say(text, cls = "") {
  const m = $("msg");
  m.textContent = text || "\u00a0";
  m.className = `msg ${cls}`;
}

function sparkle(r, c) {
  const el = cellEls[r * game.puzzle.size + c];
  for (let i = 0; i < 7; i++) {
    const s = document.createElement("i");
    s.className = "spark";
    const a = (Math.PI * 2 * i) / 7 + Math.random() * 0.5;
    const d = 22 + Math.random() * 12;
    s.style.setProperty("--dx", `${Math.cos(a) * d}px`);
    s.style.setProperty("--dy", `${Math.sin(a) * d}px`);
    s.style.background = `var(--r${(i * 2) % 9})`;
    el.append(s);
    setTimeout(() => s.remove(), 650);
  }
}

function pick(list) {
  let t;
  do t = list[Math.floor(Math.random() * list.length)];
  while (t === lastMsg && list.length > 1);
  lastMsg = t;
  return t;
}

function confetti() {
  const box = $("confetti");
  for (let i = 0; i < 36; i++) {
    const p = document.createElement("i");
    p.className = "conf";
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = `var(--r${i % 9})`;
    p.style.setProperty("--rot", `${200 + Math.random() * 400}deg`);
    p.style.animationDelay = `${Math.random() * 0.6}s`;
    box.append(p);
    setTimeout(() => p.remove(), 3200);
  }
}

// ---------- input: one tap = X, quick double tap = cat, no X flash in between ----------
function flushWait(apply = true) {
  if (!wait) return;
  const { r, c, timer } = wait;
  clearTimeout(timer);
  wait = null;
  if (apply) applyEvent(toggleX(game, r, c), r, c);
}

function onPointer(e, r, c) {
  if (e.button && e.button !== 0) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  if (game.won) return;
  const v = game.cells[r][c];
  if (v === CAT) {
    flushWait(true);
    applyEvent(removeCat(game, r, c), r, c);
    return;
  }
  if (wait && wait.r === r && wait.c === c) {
    clearTimeout(wait.timer);
    wait = null;
    applyEvent(putCat(game, r, c, { autoX: data.settings.autoX }), r, c);
    return;
  }
  flushWait(true);
  wait = {
    r,
    c,
    timer: setTimeout(() => {
      wait = null;
      applyEvent(toggleX(game, r, c), r, c);
    }, TAP_MS),
  };
}

function afterCat(ev, r, c) {
  const cel = data.settings.celebrations;
  if (cel) {
    sparkle(r, c);
    say(STREAKS[ev.streak] || pick(GOOD), "good");
  } else say("");
  sfx.cat(ev.streak);
}

function applyEvent(ev, r, c) {
  if (ev.type !== "hint" && ev.type !== "none") focus = null;
  switch (ev.type) {
    case "none":
      return;
    case "cat":
      afterCat(ev, r, c);
      break;
    case "win":
      return finish(ev.cell || [r, c]);
    case "mistake":
      say(pick(BAD), "bad");
      sfx.bad();
      break;
    case "blocked":
      // The red cat is already obvious. No extra banner or button.
      break;
    case "retired":
      say("");
      break;
    case "mark":
    case "clear":
      if (!$("msg").classList.contains("hint")) say("");
      break;
    default:
      if (!$("msg").classList.contains("hint")) say("");
  }
  persist();
  paint({ pop: ev.type === "cat" ? [r, c] : null, shake: ev.type === "mistake" ? ev.cell || [r, c] : null });
}

function finish(cell) {
  persist();
  paint({ pop: cell });
  const res = recordWin(data.stats, game);
  persist();
  renderModes();
  sfx.win();
  if (data.settings.celebrations) confetti();
  say("");
  setTimeout(() => showWin(res), 900);
}

function showWin(res) {
  const g = game;
  const today = dailyKey();
  const st = g.kind === "diario" ? dailyStreak(data.stats.daily, today) : 0;
  const badges = [];
  if (!g.hints) badges.push('<span class="badge gold">Sin pistas</span>');
  if (!g.mistakes) badges.push('<span class="badge gold">Sin errores</span>');
  if (g.bestStreak >= 3) badges.push(`<span class="badge">Mejor racha ×${g.bestStreak}</span>`);
  if (res.newBest) badges.push('<span class="badge gold">Nuevo récord</span>');
  if (st > 0) badges.push(`<span class="badge gold">${st} ${st === 1 ? "día seguido" : "días seguidos"} 🔥</span>`);
  if (res.levelChanged) badges.push(`<span class="badge gold">${capitalize(res.level)}</span>`);
  else badges.push(`<span class="badge">${capitalize(res.level)}</span>`);
  const d = $("dlg-win");
  d.innerHTML = `<div class="win">
    <svg class="win-cat" aria-hidden="true"><use href="#cat"/></svg>
    <h2>¡Michis en su lugar!</h2>
    <p class="sub">${g.puzzle.size}×${g.puzzle.size} en ${formatTime(g.elapsed)}${g.mistakes ? ` · ${g.mistakes} ${g.mistakes === 1 ? "error" : "errores"}` : ""}${g.hints ? ` · ${g.hints} ${g.hints === 1 ? "pista" : "pistas"}` : ""}</p>
    <div class="badges">${badges.join("")}</div>
    <div class="close-row">
      <button type="button" class="btn ghost" data-act="close">Ver tablero</button>
      <button type="button" class="btn" data-act="next">${g.kind === "diario" ? "Jugar otro" : "Otro michi"}</button>
    </div></div>`;
  d.onclick = (e) => {
    const a = e.target.closest("[data-act]")?.dataset.act;
    if (!a) return;
    d.close();
    if (a === "next") startMode("libre", true);
  };
  if (!d.open) d.showModal();
}

$("btn-undo").onclick = () => {
  flushWait(false);
  if (undo(game)) {
    focus = null;
    say("");
    persist();
    paint();
  }
};
$("btn-redo").onclick = () => {
  flushWait(false);
  if (redo(game)) {
    focus = null;
    say("");
    persist();
    paint();
  }
};
$("btn-reset").onclick = () => {
  flushWait(false);
  if (reset(game)) {
    focus = null;
    say("Tablero limpio");
    persist();
    paint();
  }
};
$("btn-autox").onclick = () => {
  flushWait(true);
  const k = autoX(game);
  say(k ? "Marqué las casillas descartadas" : "No hay nada más para marcar");
  persist();
  paint();
};
$("btn-hint").onclick = () => {
  flushWait(true);
  const h = useHint(game, { autoX: data.settings.autoX });
  if (h.type === "hint") {
    focus = { ...h.focus, cell: h.cell };
    say(`${h.why} Tocá Pista otra vez y lo pongo.`, "hint");
    persist();
    paint();
  } else if (h.type === "retire-first") {
    say("Ese gato no iba", "bad");
  } else if (h.type === "revealed" || h.type === "win" || h.type === "cat") {
    applyEvent(h.type === "win" || h.type === "cat" ? h : { type: h.type, cell: h.cell }, h.cell[0], h.cell[1]);
    if (h.type === "revealed") {
      focus = null;
      sparkle(h.cell[0], h.cell[1]);
      say("Ahí va", "good");
      sfx.cat(1);
    }
  }
};
$("btn-new").onclick = () => startMode("libre", true);

// ---------- settings and stats ----------
function sizeOptions(sel) {
  return SIZES.map((n) => `<option value="${n}" ${n === sel ? "selected" : ""}>${n}×${n}</option>`).join("");
}

$("btn-settings").onclick = () => {
  const s = data.settings;
  const d = $("dlg-settings");
  const row = (k, t, sub) => `<label class="toggle"><span>${t}<small>${sub}</small></span><input type="checkbox" data-k="${k}" ${s[k] ? "checked" : ""}></label>`;
  d.innerHTML = `<h2>Ajustes</h2>
    ${row("sound", "Sonido", "Un toque suave al acertar")}
    ${row("celebrations", "Festejos", "Mensajes, brillos y confeti")}
    ${row("helps", "Ayudas", "Pista y Xs automáticas, siempre gratis")}
    ${row("autoX", "Xs solas", "Al poner un gato, marca lo que queda descartado")}
    <div class="range">
      <span>Tamaños<small>El diario es siempre 7×7. En Jugar el tamaño sigue tu nivel, dentro de este rango.</small></span>
      <div class="range-picks">
        <label>De <select id="size-min" data-k="sizeMin">${sizeOptions(s.sizeMin)}</select></label>
        <label>a <select id="size-max" data-k="sizeMax">${sizeOptions(s.sizeMax)}</select></label>
      </div>
      <p class="now">Ahora: ${capitalize(data.stats.level)}</p>
    </div>
    <p class="now">${HOW}</p>
    <div class="close-row"><button type="button" class="btn" data-act="close">Listo</button></div>`;
  const syncRange = () => {
    let lo = Number(d.querySelector("#size-min").value);
    let hi = Number(d.querySelector("#size-max").value);
    [lo, hi] = clampRange(lo, hi);
    s.sizeMin = lo;
    s.sizeMax = hi;
    d.querySelector("#size-min").value = String(lo);
    d.querySelector("#size-max").value = String(hi);
    persist();
  };
  d.onchange = (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    if (k === "sizeMin" || k === "sizeMax") return syncRange();
    s[k] = e.target.checked;
    persist();
    paint();
  };
  d.onclick = (e) => e.target.closest("[data-act]") && d.close();
  d.showModal();
};

$("btn-stats").onclick = () => {
  const st = data.stats;
  const streak = dailyStreak(st.daily, dailyKey());
  const rows = SIZES.map((n) => {
    const p = st.perSize[n];
    return `<tr><td>${n}×${n}</td><td>${p ? p.won : 0}</td><td>${p ? formatTime(p.best) : "-"}</td><td>${p ? formatTime(p.total / p.won) : "-"}</td></tr>`;
  }).join("");
  const d = $("dlg-stats");
  d.innerHTML = `<h2>Estadísticas</h2>
    <div class="stat-grid">
      <div class="stat"><b>${capitalize(st.level)}</b><small>nivel</small></div>
      <div class="stat"><b>${streak}</b><small>días seguidos</small></div>
      <div class="stat"><b>${st.won}</b><small>resueltos</small></div>
      <div class="stat"><b>${st.noHintWins}</b><small>sin pistas</small></div>
      <div class="stat"><b>${st.hints}</b><small>pistas usadas</small></div>
      <div class="stat"><b>${st.mistakes}</b><small>errores</small></div>
    </div>
    <table class="stat-table"><tr><th>Tamaño</th><th>Ganados</th><th>Mejor</th><th>Promedio</th></tr>${rows}</table>
    <div class="close-row"><button type="button" class="btn" data-act="close">Cerrar</button></div>`;
  d.onclick = (e) => e.target.closest("[data-act]") && d.close();
  d.showModal();
};

// ---------- timer ----------
let last = performance.now();
function tickTimer() {
  $("timer").textContent = formatTime(game.elapsed);
}
setInterval(() => {
  const now = performance.now();
  if (!document.hidden && game && !game.won && !document.querySelector("dialog[open]")) {
    game.elapsed += (now - last) / 1000;
    tickTimer();
  }
  last = now;
}, 500);
setInterval(() => game && !game.won && persist(), 5000);
document.addEventListener("visibilitychange", () => {
  last = performance.now();
  if (document.hidden) persist();
});
addEventListener("pagehide", persist);

// ---------- go ----------
startMode(mode);

if ("serviceWorker" in navigator && window.top === window && location.protocol === "https:") {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // An update may reload once. Never on first install, and never again in this session.
    if (hadController) reloadOnce(window.sessionStorage, () => location.reload());
  });
}
