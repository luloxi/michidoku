// Michidoku game state: marks, cats, mistakes, undo/redo, hints. No DOM.
import { SIZES, generate, hint as nextHint, autoMarks } from "./core.js";

export const EMPTY = 0;
export const MARK = 1;
export const CAT = 2;

export function newGame(size, seed, extra = {}) {
  const puzzle = extra.puzzle || generate(size, seed);
  return {
    puzzle,
    kind: extra.kind || "libre",
    key: extra.key || `${size}-${seed}`,
    cells: Array.from({ length: size }, () => new Array(size).fill(EMPTY)),
    mistake: null,
    past: [],
    future: [],
    streak: 0,
    bestStreak: 0,
    mistakes: 0,
    hints: 0,
    elapsed: 0,
    won: false,
    pending: null,
  };
}

const snap = (g) => ({ cells: g.cells.map((r) => r.slice()), mistake: g.mistake ? [...g.mistake] : null });

function push(g) {
  g.past.push(snap(g));
  if (g.past.length > 500) g.past.shift();
  g.future = [];
}

export function cats(g) {
  const out = [];
  g.cells.forEach((row, r) => row.forEach((v, c) => v === CAT && !(g.mistake && g.mistake[0] === r && g.mistake[1] === c) && out.push([r, c])));
  return out;
}

function checkWin(g) {
  if (!g.mistake && cats(g).length === g.puzzle.size) g.won = true;
  return g.won;
}

function fillAutoX(g) {
  for (const [r, c] of autoMarks(g.puzzle.regions, cats(g))) {
    if (g.cells[r][c] === EMPTY) g.cells[r][c] = MARK;
  }
}

function applyCat(g, r, c, autoFill) {
  g.cells[r][c] = CAT;
  if (g.puzzle.solution[r] === c) {
    g.mistake = null;
    g.streak++;
    g.bestStreak = Math.max(g.bestStreak, g.streak);
    if (autoFill) fillAutoX(g);
    if (checkWin(g)) return { type: "win", streak: g.streak, cell: [r, c] };
    return { type: "cat", streak: g.streak, region: g.puzzle.regions[r][c], row: r, col: c };
  }
  g.mistake = [r, c];
  g.mistakes++;
  g.streak = 0;
  return { type: "mistake", cell: [r, c] };
}

/** Single tap: empty ↔ X. Notes stay free even while a wrong cat is on the board. */
export function toggleX(g, r, c) {
  if (g.won) return { type: "none" };
  const isMistake = g.mistake && g.mistake[0] === r && g.mistake[1] === c;
  if (isMistake) return removeCat(g, r, c);
  if (g.cells[r][c] === CAT) return { type: "none" };
  g.pending = null;
  push(g);
  if (g.cells[r][c] === MARK) {
    g.cells[r][c] = EMPTY;
    return { type: "clear" };
  }
  g.cells[r][c] = MARK;
  return { type: "mark" };
}

/** Double tap: place a cat. A wrong cat already on the board must be removed first. */
export function putCat(g, r, c, opts = {}) {
  if (g.won) return { type: "none" };
  const isMistake = g.mistake && g.mistake[0] === r && g.mistake[1] === c;
  if (isMistake) return removeCat(g, r, c);
  if (g.mistake) return { type: "blocked" };
  if (g.cells[r][c] === CAT) return { type: "none" };
  g.pending = null;
  push(g);
  return applyCat(g, r, c, !!opts.autoX);
}

/** Tap on a placed cat (including a red one) removes it. */
export function removeCat(g, r, c) {
  if (g.won || g.cells[r][c] !== CAT) return { type: "none" };
  const isMistake = g.mistake && g.mistake[0] === r && g.mistake[1] === c;
  if (g.mistake && !isMistake) return { type: "blocked" };
  g.pending = null;
  push(g);
  g.cells[r][c] = EMPTY;
  g.mistake = null;
  return { type: isMistake ? "retired" : "clear" };
}

export function undo(g) {
  const s = g.past.pop();
  if (!s || g.won) return false;
  g.future.push(snap(g));
  g.cells = s.cells;
  g.mistake = s.mistake;
  g.pending = null;
  return true;
}

export function redo(g) {
  const s = g.future.pop();
  if (!s || g.won) return false;
  g.past.push(snap(g));
  g.cells = s.cells;
  g.mistake = s.mistake;
  g.pending = null;
  return true;
}

export function reset(g) {
  if (g.won) return false;
  push(g);
  g.cells = g.cells.map((row) => row.map(() => EMPTY));
  g.mistake = null;
  g.streak = 0;
  g.pending = null;
  return true;
}

/**
 * Hint, free and unlimited. First call explains the next deduction and highlights it,
 * second call in a row puts the cat there.
 */
export function useHint(g, opts = {}) {
  if (g.won) return { type: "none" };
  if (g.mistake) return { type: "retire-first", cell: g.mistake };
  const p = g.pending;
  if (p && g.cells[p.cell[0]][p.cell[1]] !== CAT) {
    const [r, c] = p.cell;
    push(g);
    const ev = applyCat(g, r, c, !!opts.autoX);
    g.pending = null;
    return ev.type === "win" ? ev : { type: "revealed", cell: p.cell };
  }
  const h = nextHint(g.puzzle.regions, cats(g), g.puzzle.solution);
  if (!h) return { type: "none" };
  g.hints++;
  g.pending = h;
  return { type: "hint", ...h };
}

/** Fill X on everything the placed cats rule out. Marks are notes, free to change. */
export function autoX(g) {
  if (g.won || g.mistake) return 0;
  const todo = autoMarks(g.puzzle.regions, cats(g)).filter(([r, c]) => g.cells[r][c] === EMPTY);
  if (!todo.length) return 0;
  push(g);
  for (const [r, c] of todo) g.cells[r][c] = MARK;
  return todo.length;
}

export function serialize(g) {
  return {
    size: g.puzzle.size,
    seed: g.puzzle.seed,
    regions: g.puzzle.regions,
    solution: g.puzzle.solution,
    kind: g.kind,
    key: g.key,
    cells: g.cells,
    mistake: g.mistake,
    streak: g.streak,
    bestStreak: g.bestStreak,
    mistakes: g.mistakes,
    hints: g.hints,
    elapsed: g.elapsed,
    won: g.won,
  };
}

function gridOf(value, n, cellOk) {
  if (!Array.isArray(value) || value.length !== n) return false;
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== n) return false;
    for (const v of row) if (!cellOk(v)) return false;
  }
  return true;
}

/** Shape check only: never generates, never throws. */
export function validSave(s) {
  if (!s || typeof s !== "object") return false;
  if (!SIZES.includes(s.size) || !Number.isFinite(s.seed)) return false;
  if (!gridOf(s.cells, s.size, (v) => v === EMPTY || v === MARK || v === CAT)) return false;
  if (s.mistake != null) {
    if (!Array.isArray(s.mistake) || s.mistake.length !== 2) return false;
    const [r, c] = s.mistake;
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= s.size || c >= s.size) return false;
  }
  if (s.regions != null && !gridOf(s.regions, s.size, (v) => Number.isInteger(v) && v >= 0 && v < s.size)) return false;
  if (s.solution != null) {
    if (!Array.isArray(s.solution) || s.solution.length !== s.size) return false;
    if (!s.solution.every((c) => Number.isInteger(c) && c >= 0 && c < s.size)) return false;
  }
  return true;
}

function puzzleFromSave(s) {
  if (s.regions && s.solution) {
    return {
      size: s.size,
      seed: s.seed,
      regions: s.regions.map((row) => row.slice()),
      solution: s.solution.slice(),
    };
  }
  try {
    return generate(s.size, s.seed);
  } catch {
    return null;
  }
}

/** Rebuild a game from a save. Returns null if the save is invalid; never throws, never retries. */
export function restore(s) {
  if (!validSave(s)) return null;
  const puzzle = puzzleFromSave(s);
  if (!puzzle) return null;
  const g = newGame(s.size, s.seed, { kind: s.kind, key: s.key, puzzle });
  Object.assign(g, {
    cells: s.cells.map((row) => row.slice()),
    mistake: s.mistake ? [...s.mistake] : null,
    streak: s.streak || 0,
    bestStreak: s.bestStreak || 0,
    mistakes: s.mistakes || 0,
    hints: s.hints || 0,
    elapsed: s.elapsed || 0,
    won: !!s.won,
  });
  return g;
}

/** Take a stored game, or drop it once if it cannot be restored. */
export function takeSavedGame(games, key) {
  if (!games || !Object.prototype.hasOwnProperty.call(games, key)) return null;
  const g = restore(games[key]);
  if (!g) {
    delete games[key];
    return null;
  }
  return g;
}
