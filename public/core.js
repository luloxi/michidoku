// Michidoku core: puzzle generation, solving, hints. Pure functions, no DOM.
// Deterministic: the same seed gives the same puzzle on every device.
// Sizes 10-12 use a precomputed unique bank so a phone never waits to generate.
import { BANK } from "./puzzles.js";

export const SIZES = [5, 6, 7, 8, 9, 10, 11, 12];

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Random placement of n cats: one per row/column, none touching. Returns cols[row]. */
export function randomLayout(n, rand) {
  const cols = new Array(n).fill(-1);
  const used = new Array(n).fill(false);
  function go(r) {
    if (r === n) return true;
    for (const c of shuffle([...Array(n).keys()], rand)) {
      if (used[c]) continue;
      if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
      cols[r] = c;
      used[c] = true;
      if (go(r + 1)) return true;
      used[c] = false;
      cols[r] = -1;
    }
    return false;
  }
  return go(0) ? cols : null;
}

/** Grow n regions from the cat cells until the grid is covered. regions[r][c] = region index. */
export function growRegions(n, cols, rand) {
  const grid = Array.from({ length: n }, () => new Array(n).fill(-1));
  cols.forEach((c, r) => (grid[r][c] = r));
  let free = n * n - n;
  const edge = [];
  const push = (r, c) => edge.push([r, c]);
  cols.forEach((c, r) => push(r, c));
  while (free > 0) {
    // pick a random region-owned cell with a free neighbour
    const i = Math.floor(rand() * edge.length);
    const [r, c] = edge[i];
    const opts = [];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n && grid[rr][cc] === -1) opts.push([rr, cc]);
    }
    if (!opts.length) {
      edge.splice(i, 1);
      continue;
    }
    const [rr, cc] = opts[Math.floor(rand() * opts.length)];
    grid[rr][cc] = grid[r][c];
    push(rr, cc);
    free--;
  }
  return grid;
}

/** Count solutions (stops at `limit`). regions: n x n grid of region ids 0..n-1. */
export function countSolutions(regions, limit = 2) {
  const n = regions.length;
  const colUsed = new Array(n).fill(false);
  const regUsed = new Array(n).fill(false);
  const cols = new Array(n).fill(-1);
  let count = 0;
  function go(r) {
    if (count >= limit) return;
    if (r === n) {
      count++;
      return;
    }
    for (let c = 0; c < n; c++) {
      if (colUsed[c]) continue;
      const g = regions[r][c];
      if (regUsed[g]) continue;
      if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
      colUsed[c] = regUsed[g] = true;
      cols[r] = c;
      go(r + 1);
      colUsed[c] = regUsed[g] = false;
      cols[r] = -1;
    }
  }
  go(0);
  return count;
}

/** First solution as cols[row], or null. */
export function solve(regions) {
  const n = regions.length;
  const colUsed = new Array(n).fill(false);
  const regUsed = new Array(n).fill(false);
  const cols = new Array(n).fill(-1);
  function go(r) {
    if (r === n) return true;
    for (let c = 0; c < n; c++) {
      if (colUsed[c]) continue;
      const g = regions[r][c];
      if (regUsed[g]) continue;
      if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
      colUsed[c] = regUsed[g] = true;
      cols[r] = c;
      if (go(r + 1)) return true;
      colUsed[c] = regUsed[g] = false;
      cols[r] = -1;
    }
    return false;
  }
  return go(0) ? cols : null;
}

function connectedWithout(regions, g, skipR, skipC) {
  const n = regions.length;
  const cells = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (regions[r][c] === g && !(r === skipR && c === skipC)) cells.push([r, c]);
  if (!cells.length) return false;
  const seen = new Set([cells[0][0] * n + cells[0][1]]);
  const q = [cells[0]];
  while (q.length) {
    const [r, c] = q.pop();
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n || (rr === skipR && cc === skipC)) continue;
      if (regions[rr][cc] === g && !seen.has(rr * n + cc)) {
        seen.add(rr * n + cc);
        q.push([rr, cc]);
      }
    }
  }
  return seen.size === cells.length;
}

/** Nudge region borders (keeping the layout valid and regions connected) until the solution is unique. */
function refine(regions, layout, rand, steps) {
  const n = regions.length;
  let count = countSolutions(regions, 30);
  for (let i = 0; i < steps && count > 1; i++) {
    const r = Math.floor(rand() * n);
    const c = Math.floor(rand() * n);
    if (layout[r] === c) continue;
    const g = regions[r][c];
    const opts = [];
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < n && cc < n && regions[rr][cc] !== g) opts.push(regions[rr][cc]);
    }
    if (!opts.length || !connectedWithout(regions, g, r, c)) continue;
    const to = opts[Math.floor(rand() * opts.length)];
    regions[r][c] = to;
    const k = countSolutions(regions, 30);
    if (k <= count) count = k;
    else regions[r][c] = g;
  }
  return count;
}

/**
 * Puzzle for (size, seed). Always has exactly one solution.
 * Returns { size, seed, regions, solution } with solution[row] = col.
 */
export function generate(size, seed) {
  if (size >= 10) return fromBank(size, seed);
  const rand = rng(seed ^ Math.imul(size, 2654435761));
  for (let attempt = 0; attempt < 400; attempt++) {
    const layout = randomLayout(size, rand);
    if (!layout) continue;
    const regions = growRegions(size, layout, rand);
    if (refine(regions, layout, rand, 600) === 1 && countSolutions(regions, 2) === 1) return { size, seed, regions, solution: layout };
  }
  throw new Error("no se pudo generar un puzzle");
}


function fromBank(size, seed) {
  const list = BANK[size];
  if (!list || !list.length) throw new Error("no se pudo generar un puzzle");
  const i = hashSeed(`michi-bank-${size}-${seed}`) % list.length;
  const p = list[i];
  return { size, seed, regions: p.regions.map((row) => row.slice()), solution: p.solution.slice() };
}

export function dailyKey(date = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export const DAILY_SIZE = 7;

export function dailySeed(key) {
  return hashSeed(`michidoku-diario-${key}`);
}

export function dailyPuzzle(key) {
  return generate(DAILY_SIZE, dailySeed(key));
}

/** Cells that touch (8 directions) a cell. */
export function touches(r1, c1, r2, c2) {
  return Math.abs(r1 - r2) <= 1 && Math.abs(c1 - c2) <= 1 && !(r1 === r2 && c1 === c2);
}

/** Cells a cat at (r,c) rules out: its row, column, region and neighbours. */
export function eliminatedBy(regions, r, c) {
  const n = regions.length;
  const out = [];
  for (let rr = 0; rr < n; rr++) {
    for (let cc = 0; cc < n; cc++) {
      if (rr === r && cc === c) continue;
      if (rr === r || cc === c || regions[rr][cc] === regions[r][c] || touches(r, c, rr, cc)) out.push([rr, cc]);
    }
  }
  return out;
}

const ROW = "fila";
const COL = "columna";

/**
 * Next logical step for a position. `cats` = list of [r,c] already (correctly) placed.
 * Returns { cell:[r,c], why, focus:{kind,idx} } where focus is what to highlight.
 * Uses simple deductions, falling back to the (unique) solution when no simple rule applies.
 */
export function hint(regions, cats, solution) {
  const n = regions.length;
  const cand = Array.from({ length: n }, () => new Array(n).fill(true));
  const rowDone = new Array(n).fill(false);
  const colDone = new Array(n).fill(false);
  const regDone = new Array(n).fill(false);
  for (const [r, c] of cats) {
    rowDone[r] = colDone[c] = regDone[regions[r][c]] = true;
    cand[r][c] = false;
    for (const [rr, cc] of eliminatedBy(regions, r, c)) cand[rr][cc] = false;
  }
  const regCells = (g) => {
    const l = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (regions[r][c] === g) l.push([r, c]);
    return l;
  };
  const kill = (r, c) => {
    if (!cand[r][c]) return false;
    cand[r][c] = false;
    return true;
  };
  let last = null;
  const findSingle = () => {
    for (let g = 0; g < n; g++) {
      if (regDone[g]) continue;
      const l = regCells(g).filter(([r, c]) => cand[r][c]);
      if (l.length === 1) {
        const why = last
          ? `${last} Entonces esta zona solo puede tener su gato acá.`
          : "Esta zona tiene una sola casilla libre.";
        return { cell: l[0], why, focus: { kind: "region", idx: g } };
      }
    }
    for (let r = 0; r < n; r++) {
      if (rowDone[r]) continue;
      const l = [];
      for (let c = 0; c < n; c++) if (cand[r][c]) l.push([r, c]);
      if (l.length === 1) {
        const why = last ? `${last} Entonces la ${ROW} queda con una sola casilla.` : `En esta ${ROW} queda una sola casilla libre.`;
        return { cell: l[0], why, focus: { kind: "row", idx: r } };
      }
    }
    for (let c = 0; c < n; c++) {
      if (colDone[c]) continue;
      const l = [];
      for (let r = 0; r < n; r++) if (cand[r][c]) l.push([r, c]);
      if (l.length === 1) {
        const why = last ? `${last} Entonces la ${COL} queda con una sola casilla.` : `En esta ${COL} queda una sola casilla libre.`;
        return { cell: l[0], why, focus: { kind: "col", idx: c } };
      }
    }
    return null;
  };
  // k open regions living inside k lines (rows or columns) own those lines
  const eliminate = () => {
    const openRegs = [];
    for (let g = 0; g < n; g++) if (!regDone[g]) openRegs.push(g);
    const openRows = [];
    const openCols = [];
    for (let i = 0; i < n; i++) {
      if (!rowDone[i]) openRows.push(i);
      if (!colDone[i]) openCols.push(i);
    }
    const regRows = new Map();
    const regCols = new Map();
    for (const g of openRegs) {
      const rs = new Set();
      const cs = new Set();
      for (const [r, c] of regCells(g)) if (cand[r][c]) (rs.add(r), cs.add(c));
      regRows.set(g, rs);
      regCols.set(g, cs);
    }
    for (let k = 1; k <= Math.min(3, openRegs.length - 1); k++) {
      for (const gs of combos(openRegs, k)) {
        for (const kind of ["row", "col"]) {
          const m = kind === "row" ? regRows : regCols;
          const lines = new Set();
          for (const g of gs) for (const x of m.get(g)) lines.add(x);
          if (lines.size !== k) continue;
          let changed = 0;
          for (const x of lines) {
            for (let y = 0; y < n; y++) {
              const [r, c] = kind === "row" ? [x, y] : [y, x];
              if (!gs.includes(regions[r][c]) && kill(r, c)) changed++;
            }
          }
          if (changed) {
            const lineName = kind === "row" ? (k === 1 ? ROW : "filas") : k === 1 ? COL : "columnas";
            last = k === 1 ? `Una zona entera cae en una sola ${lineName}, así que el resto de esa ${lineName} no puede tener gato.` : `${k} zonas caben justo en ${k} ${lineName}, así que esas ${lineName} ya no pueden tener gato fuera de ellas.`;
            return true;
          }
        }
      }
    }
    // k open rows (or cols) living inside k regions own those regions
    for (let k = 1; k <= Math.min(3, openRows.length - 1); k++) {
      for (const kind of ["row", "col"]) {
        const lines = kind === "row" ? openRows : openCols;
        for (const ls of combos(lines, k)) {
          const regs = new Set();
          for (const x of ls) {
            for (let y = 0; y < n; y++) {
              const [r, c] = kind === "row" ? [x, y] : [y, x];
              if (cand[r][c]) regs.add(regions[r][c]);
            }
          }
          if (regs.size !== k) continue;
          let changed = 0;
          for (const g of regs) {
            for (const [r, c] of regCells(g)) {
              const x = kind === "row" ? r : c;
              if (!ls.includes(x) && kill(r, c)) changed++;
            }
          }
          if (changed) {
            const lineName = kind === "row" ? (k === 1 ? ROW : "filas") : k === 1 ? COL : "columnas";
            last = k === 1 ? `Esta ${lineName} solo puede tener su gato en una zona, así que esa zona no puede usar otras casillas.` : `${k} ${lineName} solo pueden tener gatos en ${k} zonas, que quedan ocupadas.`;
            return true;
          }
        }
      }
    }
    // a cat in each candidate of a region would touch a cell: cells touching all of a region's candidates
    for (const g of openRegs) {
      const l = regCells(g).filter(([r, c]) => cand[r][c]);
      if (l.length < 2 || l.length > 4) continue;
      let changed = 0;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!cand[r][c] || regions[r][c] === g) continue;
          if (l.every(([a, b]) => touches(a, b, r, c) || (a === r) || (b === c))) {
            if (kill(r, c)) changed++;
          }
        }
      }
      if (changed) {
        last = "Un gato en esta zona siempre le quitaría el lugar a otras casillas, así que esas quedan libres de gato.";
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < 200; i++) {
    const s = findSingle();
    if (s) return s;
    if (!eliminate()) break;
  }
  // no simple rule: point at the region of a correct cell not yet placed
  for (let r = 0; r < n; r++) {
    if (rowDone[r]) continue;
    return { cell: [r, solution[r]], why: "Probá con un gato en esta zona.", focus: { kind: "region", idx: regions[r][solution[r]] } };
  }
  return null;
}

function combos(arr, k) {
  const out = [];
  const cur = [];
  (function rec(i) {
    if (cur.length === k) return void out.push([...cur]);
    for (let j = i; j < arr.length; j++) {
      cur.push(arr[j]);
      rec(j + 1);
      cur.pop();
    }
  })(0);
  return out;
}

/** Cells to auto-mark with X: everything the placed cats rule out. */
export function autoMarks(regions, cats) {
  const out = new Set();
  for (const [r, c] of cats) for (const [rr, cc] of eliminatedBy(regions, r, c)) out.add(rr * regions.length + cc);
  return [...out].map((i) => [Math.floor(i / regions.length), i % regions.length]);
}
