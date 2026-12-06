import assert from "node:assert/strict";
import { test } from "node:test";
import { dailySeed, SIZES, countSolutions, dailyKey, dailyPuzzle, generate, hashSeed, hint, solve, touches, autoMarks, DAILY_SIZE } from "../public/core.js";
import { CAT, EMPTY, MARK, autoX, cats, newGame, redo, restore, retire, reset, serialize, tap, undo, useHint } from "../public/state.js";

function validSolution(p) {
  const n = p.size;
  const s = p.solution;
  assert.equal(s.length, n);
  assert.equal(new Set(s).size, n, "una por columna");
  assert.equal(new Set(s.map((c, r) => p.regions[r][c])).size, n, "una por zona");
  for (let r = 1; r < n; r++) assert.ok(Math.abs(s[r] - s[r - 1]) > 1, "sin tocarse");
}

test("every size yields puzzles with exactly one solution, over many seeds", () => {
  for (const n of SIZES) {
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

test("tap cycles empty, X, cat, empty", () => {
  const g = newGame(6, 5);
  const [r, c] = [1, g.puzzle.solution[1]];
  assert.equal(tap(g, r, c).type, "mark");
  assert.equal(g.cells[r][c], MARK);
  assert.equal(tap(g, r, c).type, "cat");
  assert.equal(g.cells[r][c], CAT);
  assert.equal(tap(g, r, c).type, "clear");
  assert.equal(g.cells[r][c], EMPTY);
});

test("a wrong cat is flagged, counted, and blocks everything until removed", () => {
  const g = newGame(6, 5);
  const [wr, wc] = wrongCell(g);
  tap(g, wr, wc);
  assert.equal(tap(g, wr, wc).type, "mistake");
  assert.deepEqual(g.mistake, [wr, wc]);
  assert.equal(g.mistakes, 1);
  assert.equal(g.streak, 0);
  assert.equal(tap(g, 3, 3).type, "blocked");
  assert.equal(g.cells[3][3], EMPTY);
  assert.equal(useHint(g).type, "retire-first");
  assert.equal(autoX(g), 0);
  assert.equal(tap(g, wr, wc).type, "retired");
  assert.equal(g.mistake, null);
  assert.equal(g.cells[wr][wc], EMPTY);
  assert.equal(tap(g, 3, 3).type, "mark");
});

test("retire button removes the wrong cat, undo reverts it too", () => {
  const g = newGame(6, 9);
  const [wr, wc] = wrongCell(g);
  tap(g, wr, wc);
  tap(g, wr, wc);
  assert.equal(retire(g).type, "retired");
  assert.equal(g.mistake, null);
  tap(g, wr, wc);
  tap(g, wr, wc);
  assert.ok(g.mistake);
  assert.equal(undo(g), true);
  assert.equal(g.mistake, null);
  assert.equal(g.mistakes, 2, "los errores quedan contados");
});

test("combo builds with correct cats, resets on a mistake, and solving wins", () => {
  const g = newGame(5, 3);
  let last;
  for (let r = 0; r < 5; r++) {
    const c = g.puzzle.solution[r];
    tap(g, r, c);
    last = tap(g, r, c);
    assert.equal(g.streak, r + 1);
  }
  assert.equal(last.type, "win");
  assert.equal(g.won, true);
  assert.equal(g.bestStreak, 5);
  assert.equal(g.hints, 0);
  assert.equal(tap(g, 0, 0).type, "none");
});

test("undo and redo are unlimited and reset clears the board", () => {
  const g = newGame(7, 11);
  for (let i = 0; i < 40; i++) assert.equal(tap(g, Math.floor(i / 7), i % 7).type, "mark");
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
    while (!g.won && guard++ < 50) {
      const h = useHint(g);
      assert.equal(h.type, "hint");
      assert.ok(h.why.length > 5);
      assert.equal(g.puzzle.solution[h.cell[0]], h.cell[1], "la pista apunta a una celda correcta");
      const r = useHint(g);
      assert.ok(r.type === "revealed" || r.type === "win");
      assert.equal(g.puzzle.solution[r.cell[0]], r.cell[1]);
    }
    assert.equal(g.won, true, `size ${n}`);
    assert.equal(g.mistake, null);
    assert.equal(g.hints, n);
  }
});

test("hints are always correct from any partial position", () => {
  for (const n of SIZES) {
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
});

test("auto X marks only cells the placed cats rule out", () => {
  const g = newGame(6, 14);
  const [r, c] = [2, g.puzzle.solution[2]];
  tap(g, r, c);
  tap(g, r, c);
  const k = autoX(g);
  assert.ok(k >= 10);
  for (const [rr, cc] of autoMarks(g.puzzle.regions, cats(g))) assert.equal(g.cells[rr][cc], MARK);
  assert.equal(g.cells[r][c], CAT);
  assert.equal(g.cells[g.puzzle.solution[0]][g.puzzle.solution[0]] === CAT, false);
  assert.equal(autoX(g), 0);
});

test("a game saves and restores to the same puzzle", () => {
  const g = newGame(8, 99, { kind: "diario", key: "2026-12-06" });
  tap(g, 0, 0);
  g.elapsed = 42;
  const copy = restore(JSON.parse(JSON.stringify(serialize(g))));
  assert.deepEqual(copy.puzzle, g.puzzle);
  assert.deepEqual(copy.cells, g.cells);
  assert.equal(copy.elapsed, 42);
  assert.equal(copy.kind, "diario");
});
