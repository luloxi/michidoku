import assert from "node:assert/strict";
import { test } from "node:test";
import { dailySeed, SIZES, countSolutions, dailyKey, dailyPuzzle, generate, hashSeed, hint, solve, touches, autoMarks, DAILY_SIZE } from "../public/core.js";
import { BANK } from "../public/puzzles.js";
import { CAT, EMPTY, MARK, autoX, cats, newGame, redo, restore, reset, serialize, takeSavedGame, undo, useHint, toggleX, putCat, removeCat, validSave } from "../public/state.js";

function validSolution(p) {
  const n = p.size;
  const s = p.solution;
  assert.equal(s.length, n);
  assert.equal(new Set(s).size, n, "una por columna");
  assert.equal(new Set(s.map((c, r) => p.regions[r][c])).size, n, "una por zona");
  for (let r = 1; r < n; r++) assert.ok(Math.abs(s[r] - s[r - 1]) > 1, "sin tocarse");
}

const SMALL = SIZES.filter((n) => n <= 9);
const LARGE = SIZES.filter((n) => n >= 10);

test("every small size yields puzzles with exactly one solution, over many seeds", () => {
  for (const n of SMALL) {
    for (let seed = 1; seed <= 25; seed++) {
      const p = generate(n, seed);
      validSolution(p);
      assert.equal(countSolutions(p.regions, 5), 1, `${n} seed ${seed}`);
      assert.deepEqual(solve(p.regions), p.solution);
      const ids = new Set(p.regions.flat());
      assert.equal(ids.size, n, "n zonas");
    }
  }
});

test("large sizes are unique, instant, and stable per seed", () => {
  for (const n of LARGE) {
    assert.ok((BANK[n] || []).length >= 8, `${n} has a bank`);
    for (const p of BANK[n]) {
      const wrapped = { size: n, seed: 0, regions: p.regions, solution: p.solution };
      validSolution(wrapped);
      assert.equal(countSolutions(p.regions, 5), 1, `${n} bank`);
    }
    const t0 = Date.now();
    const a = generate(n, 123);
    const b = generate(n, 123);
    const c = generate(n, 456);
    assert.ok(Date.now() - t0 < 80, `${n} generate should be instant on a phone`);
    validSolution(a);
    assert.deepEqual(a.regions, b.regions);
    assert.deepEqual(a.solution, b.solution);
    assert.equal(countSolutions(a.regions, 2), 1);
    assert.ok(JSON.stringify(a.regions) !== JSON.stringify(c.regions) || JSON.stringify(a.solution) !== JSON.stringify(c.solution) || BANK[n].length === 1);
  }
});

test("regions are connected", () => {
  for (const n of SIZES) {
    const p = generate(n, 77);
    for (let g = 0; g < n; g++) {
      const cells = [];
      p.regions.forEach((row, r) => row.forEach((v, c) => v === g && cells.push([r, c])));
      const seen = new Set([cells[0].join()]);
      const q = [cells[0]];
      while (q.length) {
        const [r, c] = q.pop();
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = [r + dr, c + dc];
          if (p.regions[k[0]]?.[k[1]] === g && !seen.has(k.join())) (seen.add(k.join()), q.push(k));
        }
      }
      assert.equal(seen.size, cells.length, `zona ${g} de ${n} conexa`);
    }
  }
});

test("same seed, same puzzle, and the daily is stable per date", () => {
  assert.deepEqual(generate(7, 123), generate(7, 123));
  assert.notDeepEqual(generate(7, 123).regions, generate(7, 124).regions);
  const a = dailyPuzzle("2026-12-06");
  const b = dailyPuzzle("2026-12-06");
  assert.deepEqual(a, b);
  assert.equal(a.size, DAILY_SIZE);
  assert.notDeepEqual(a.regions, dailyPuzzle("2026-12-07").regions);
  assert.deepEqual(newGame(DAILY_SIZE, dailySeed("2026-12-06")).puzzle, a);
  assert.equal(dailyKey(new Date(2026, 11, 6)), "2026-12-06");
  assert.equal(hashSeed("x"), hashSeed("x"));
});

test("a cat cannot touch another, diagonals included", () => {
  assert.equal(touches(2, 2, 3, 3), true);
  assert.equal(touches(2, 2, 2, 3), true);
  assert.equal(touches(2, 2, 4, 2), false);
  assert.equal(touches(2, 2, 2, 2), false);
});

function wrongCell(g) {
  const n = g.puzzle.size;
  for (let c = 0; c < n; c++) if (c !== g.puzzle.solution[0]) return [0, c];
}

test("a single toggle marks X, a second toggle clears it, and putCat places the cat", () => {
  const g = newGame(6, 5);
  const [r, c] = [1, g.puzzle.solution[1]];
  assert.equal(toggleX(g, r, c).type, "mark");
  assert.equal(g.cells[r][c], MARK);
  assert.equal(toggleX(g, r, c).type, "clear");
  assert.equal(g.cells[r][c], EMPTY);
  assert.equal(putCat(g, r, c).type, "cat");
  assert.equal(g.cells[r][c], CAT);
  assert.equal(removeCat(g, r, c).type, "clear");
  assert.equal(g.cells[r][c], EMPTY);
});

test("a wrong cat is flagged and counted, and only that cat must be removed before placing another", () => {
  const g = newGame(6, 5);
  const [wr, wc] = wrongCell(g);
  assert.equal(putCat(g, wr, wc).type, "mistake");
  assert.deepEqual(g.mistake, [wr, wc]);
  assert.equal(g.mistakes, 1);
  assert.equal(g.streak, 0);
  assert.equal(putCat(g, 3, 3).type, "blocked");
  assert.equal(g.cells[3][3], EMPTY);
  assert.equal(toggleX(g, 3, 3).type, "mark", "las X siguen siendo notas libres");
  assert.equal(useHint(g).type, "retire-first");
  assert.equal(autoX(g), 0);
  assert.equal(removeCat(g, wr, wc).type, "retired");
  assert.equal(g.mistake, null);
  assert.equal(g.cells[wr][wc], EMPTY);
  assert.equal(toggleX(g, 3, 3).type, "clear");
});

test("undo reverts a wrong cat, and mistakes stay counted", () => {
  const g = newGame(6, 9);
  const [wr, wc] = wrongCell(g);
  putCat(g, wr, wc);
  assert.ok(g.mistake);
  assert.equal(undo(g), true);
  assert.equal(g.mistake, null);
  putCat(g, wr, wc);
  assert.equal(g.mistakes, 2, "los errores quedan contados");
  assert.equal(removeCat(g, wr, wc).type, "retired");
});

test("combo builds with correct cats, resets on a mistake, and solving wins", () => {
  const g = newGame(5, 3);
  let last;
  for (let r = 0; r < 5; r++) {
    last = putCat(g, r, g.puzzle.solution[r]);
    assert.equal(g.streak, r + 1);
  }
  assert.equal(last.type, "win");
  assert.equal(g.won, true);
  assert.equal(g.bestStreak, 5);
  assert.equal(g.hints, 0);
  assert.equal(putCat(g, 0, 0).type, "none");
});

test("a correct cat can auto-fill X on everything it rules out, in the same undo step", () => {
  const g = newGame(6, 14);
  const [r, c] = [2, g.puzzle.solution[2]];
  const ev = putCat(g, r, c, { autoX: true });
  assert.equal(ev.type, "cat");
  const marked = autoMarks(g.puzzle.regions, cats(g));
  assert.ok(marked.length >= 10);
  for (const [rr, cc] of marked) assert.equal(g.cells[rr][cc], MARK);
  assert.equal(g.cells[r][c], CAT);
  assert.equal(autoX(g), 0);
  assert.equal(undo(g), true);
  assert.ok(g.cells.every((row) => row.every((v) => v === EMPTY)));
});

test("undo and redo are unlimited and reset clears the board", () => {
  const g = newGame(7, 11);
  for (let i = 0; i < 40; i++) assert.equal(toggleX(g, Math.floor(i / 7), i % 7).type, "mark");
  let n = 0;
  while (undo(g)) n++;
  assert.equal(n, 40);
  assert.ok(g.cells.every((row) => row.every((v) => v === EMPTY)));
  let m = 0;
  while (redo(g)) m++;
  assert.equal(m, n);
  assert.equal(reset(g), true);
  assert.ok(g.cells.every((row) => row.every((v) => v === EMPTY)));
});

test("hints: first explains, second places the right cat, and a full game can be solved with them", () => {
  for (const n of SIZES) {
    const g = newGame(n, 21);
    let guard = 0;
    while (!g.won && guard++ < 80) {
      const h = useHint(g, { autoX: true });
      assert.equal(h.type, "hint");
      assert.ok(h.why.length > 5);
      assert.equal(g.puzzle.solution[h.cell[0]], h.cell[1], "la pista apunta a una celda correcta");
      const r = useHint(g, { autoX: true });
      assert.ok(r.type === "revealed" || r.type === "win" || r.type === "cat");
      assert.equal(g.puzzle.solution[(r.cell || h.cell)[0]], (r.cell || h.cell)[1]);
    }
    assert.equal(g.won, true, `size ${n}`);
    assert.equal(g.mistake, null);
    assert.equal(g.hints, n);
  }
});

test("hints are always correct from any partial position", () => {
  for (const n of SMALL) {
    for (let seed = 40; seed < 60; seed++) {
      const p = generate(n, seed);
      const placed = [];
      for (let r = 0; r < n; r++) {
        const h = hint(p.regions, placed, p.solution);
        assert.equal(p.solution[h.cell[0]], h.cell[1], `${n}/${seed}/${r}`);
        placed.push([r, p.solution[r]]);
      }
      assert.equal(hint(p.regions, placed, p.solution), null);
    }
  }
  for (const n of LARGE) {
    const p = generate(n, 7);
    const placed = [];
    for (let r = 0; r < n; r++) {
      const h = hint(p.regions, placed, p.solution);
      assert.equal(p.solution[h.cell[0]], h.cell[1], `${n}/bank/${r}`);
      placed.push([r, p.solution[r]]);
    }
  }
});


test("a game saves and restores including the puzzle, so a later load does not regenerate", () => {
  const g = newGame(8, 99, { kind: "diario", key: "2026-12-06" });
  toggleX(g, 0, 0);
  g.elapsed = 42;
  const raw = JSON.parse(JSON.stringify(serialize(g)));
  assert.ok(raw.regions);
  assert.ok(raw.solution);
  const copy = restore(raw);
  assert.ok(copy);
  assert.deepEqual(copy.puzzle, g.puzzle);
  assert.deepEqual(copy.cells, g.cells);
  assert.equal(copy.elapsed, 42);
  assert.equal(copy.kind, "diario");
});

test("a corrupt last game is discarded once and never retried", () => {
  const bad = [
    null,
    undefined,
    { size: 7, seed: 1 },
    { size: 99, seed: 1, cells: [[0]] },
    { size: 7, seed: "x", cells: Array.from({ length: 7 }, () => Array(7).fill(0)) },
    { size: 7, seed: 1, cells: Array.from({ length: 7 }, () => [0, 0]) },
    { size: 7, seed: 1, cells: "nope" },
    { size: 7, seed: 1, cells: Array.from({ length: 7 }, () => Array(7).fill(0)), mistake: "boom" },
  ];
  for (const s of bad) {
    assert.equal(validSave(s), false, JSON.stringify(s));
    assert.equal(restore(s), null, "restore must not throw or retry");
  }

  const games = { libre: { size: 7, seed: 1, cells: [[0], [0]] } };
  let boots = 0;
  const boot = () => {
    boots++;
    return takeSavedGame(games, "libre");
  };
  assert.equal(boot(), null);
  assert.equal("libre" in games, false, "the bad save is dropped, not kept for the next load");
  assert.equal(boot(), null);
  assert.equal(boots, 2);
  assert.equal(takeSavedGame(games, "libre"), null);

  // A legacy save (size+seed+cells, no regions) still restores, once, to the same puzzle.
  const legacy = serialize(newGame(6, 5, { kind: "libre", key: "libre" }));
  delete legacy.regions;
  delete legacy.solution;
  const games2 = { libre: legacy };
  const a = takeSavedGame(games2, "libre");
  assert.ok(a);
  assert.equal(a.puzzle.size, 6);
  assert.equal(games2.libre.size, 6);
  const b = takeSavedGame(games2, "libre");
  assert.deepEqual(b.puzzle, a.puzzle);
});
