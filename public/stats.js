// Stats and settings, kept in localStorage. Nothing leaves the device.

export const DEFAULT_SETTINGS = { sound: true, celebrations: true, helps: true, autoX: false };

export function emptyStats() {
  return { started: 0, won: 0, mistakes: 0, hints: 0, noHintWins: 0, bestStreak: 0, perSize: {}, daily: {} };
}

export function recordStart(stats) {
  stats.started++;
}

/** Register a finished game. Hints only count here, they never penalise. */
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
  return { newBest: s.best === game.elapsed && s.won > 1, firstWin: s.won === 1 };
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

const K = "michidoku:v1";

export function load(storage) {
  try {
    const raw = JSON.parse(storage.getItem(K) || "{}");
    return {
      settings: { ...DEFAULT_SETTINGS, ...(raw.settings || {}) },
      stats: { ...emptyStats(), ...(raw.stats || {}) },
      games: raw.games || {},
      current: raw.current || null,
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
