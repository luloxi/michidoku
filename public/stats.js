// Stats, settings and adaptive level, kept in localStorage. Nothing leaves the device.
import { SIZES } from "./core.js";
import { validSave } from "./state.js";

export const SETTINGS_REV = 2;
export const LEVELS = ["fácil", "medio", "difícil"];
export const DEFAULT_SETTINGS = {
  sound: true,
  celebrations: true,
  helps: true,
  autoX: true,
  sizeMin: 5,
  sizeMax: 12,
  rev: SETTINGS_REV,
};

export function emptyStats() {
  return { started: 0, won: 0, mistakes: 0, hints: 0, noHintWins: 0, bestStreak: 0, perSize: {}, daily: {}, level: "fácil" };
}

export function clampRange(min, max) {
  const lo = SIZES.includes(min) ? min : 5;
  const hi = SIZES.includes(max) ? max : 12;
  return lo <= hi ? [lo, hi] : [hi, lo];
}

/** Split the allowed sizes into fácil / medio / difícil. */
export function buckets(min, max) {
  const [lo, hi] = clampRange(min, max);
  const sizes = [];
  for (let n = lo; n <= hi; n++) sizes.push(n);
  const n = sizes.length;
  if (n === 1) return { fácil: sizes, medio: sizes, difícil: sizes };
  if (n === 2) return { fácil: [sizes[0]], medio: sizes, difícil: [sizes[1]] };
  const a = Math.max(1, Math.round(n / 3));
  let c = Math.max(1, Math.round(n / 3));
  let b = n - a - c;
  if (b < 1) {
    b = 1;
    if (c > 1) c--;
    else if (a > 1) {
      /* keep c */
    }
  }
  return { fácil: sizes.slice(0, a), medio: sizes.slice(a, a + b), difícil: sizes.slice(a + b) };
}

export function sizeForLevel(min, max, level, salt = 0) {
  const list = buckets(min, max)[LEVELS.includes(level) ? level : "fácil"];
  return list[((salt % list.length) + list.length) % list.length];
}

/** Rough expected time in seconds for a clean solve of size n. */
export function expectedTime(n) {
  return 15 * (n / 6) ** 2.4;
}

/**
 * Move fácil ↔ medio ↔ difícil from time (vs size), mistakes and hints.
 * Hints never "penalise" the win, they only inform the next board.
 */
export function adjustLevel(level, game) {
  const i = Math.max(0, LEVELS.indexOf(level));
  const expected = expectedTime(game.puzzle.size);
  let score = 0;
  if (game.mistakes === 0) score++;
  else if (game.mistakes >= 3) score--;
  if (game.hints === 0) score++;
  else if (game.hints >= 2) score--;
  if (game.elapsed < expected * 0.75) score++;
  else if (game.elapsed > expected * 1.8) score--;
  let next = i;
  if (score >= 2) next = Math.min(2, i + 1);
  else if (score <= -1) next = Math.max(0, i - 1);
  return LEVELS[next];
}

export function recordStart(stats) {
  stats.started++;
}

/** Register a finished game. Hints only count here, they never penalise the win itself. */
export function recordWin(stats, game) {
  const n = game.puzzle.size;
  stats.won++;
  stats.mistakes += game.mistakes;
  stats.hints += game.hints;
  if (game.hints === 0) stats.noHintWins++;
  stats.bestStreak = Math.max(stats.bestStreak, game.bestStreak);
  const s = (stats.perSize[n] ||= { won: 0, best: null, total: 0 });
  s.won++;
  s.total += game.elapsed;
  if (s.best === null || game.elapsed < s.best) s.best = game.elapsed;
  if (game.kind === "diario" && !stats.daily[game.key]) {
    stats.daily[game.key] = { time: game.elapsed, mistakes: game.mistakes, hints: game.hints };
  }
  const prev = LEVELS.includes(stats.level) ? stats.level : "fácil";
  stats.level = adjustLevel(prev, game);
  return {
    newBest: s.best === game.elapsed && s.won > 1,
    firstWin: s.won === 1,
    level: stats.level,
    levelChanged: stats.level !== prev,
  };
}

const DAY = 86400000;
const toDay = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
};

/** Consecutive days with the daily solved, ending today (or yesterday if today is still open). */
export function dailyStreak(daily, todayKey) {
  const days = new Set(Object.keys(daily).map(toDay));
  let d = toDay(todayKey);
  if (!days.has(d)) d--;
  let n = 0;
  while (days.has(d)) {
    n++;
    d--;
  }
  return n;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function capitalize(level) {
  return level ? level[0].toUpperCase() + level.slice(1) : "";
}

const K = "michidoku:v1";

function migrateSettings(raw) {
  const prev = raw.settings || {};
  const settings = { ...DEFAULT_SETTINGS, ...prev, rev: SETTINGS_REV };
  // First install of the new defaults: Xs on, full size range. An explicit later choice is kept.
  if ((prev.rev || 0) < SETTINGS_REV) {
    settings.autoX = true;
    if (!SIZES.includes(settings.sizeMin)) settings.sizeMin = 5;
    if (!SIZES.includes(settings.sizeMax)) settings.sizeMax = 12;
  }
  const [lo, hi] = clampRange(settings.sizeMin, settings.sizeMax);
  settings.sizeMin = lo;
  settings.sizeMax = hi;
  return settings;
}


function scrubGames(games) {
  const out = {};
  if (!games || typeof games !== "object") return out;
  for (const [k, s] of Object.entries(games)) {
    if (validSave(s)) out[k] = s;
  }
  return out;
}

export const RELOAD_KEY = "michidoku:reloaded";

/** Reload at most once per session. A second call is a no-op so skipWaiting/controllerchange cannot loop. */
export function reloadOnce(storage, reload) {
  try {
    if (storage.getItem(RELOAD_KEY)) return false;
    storage.setItem(RELOAD_KEY, "1");
  } catch {
    return false;
  }
  reload();
  return true;
}

export function load(storage) {
  try {
    const raw = JSON.parse(storage.getItem(K) || "{}");
    const stats = { ...emptyStats(), ...(raw.stats || {}) };
    if (!LEVELS.includes(stats.level)) stats.level = "fácil";
    return {
      settings: migrateSettings(raw),
      stats,
      games: scrubGames(raw.games),
      current: raw.current === "libre" || raw.current === "diario" ? raw.current : null,
    };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, stats: emptyStats(), games: {}, current: null };
  }
}

export function save(storage, data) {
  try {
    storage.setItem(K, JSON.stringify(data));
  } catch {
    /* storage full or blocked: playing still works */
  }
}
