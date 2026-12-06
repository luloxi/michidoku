import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS, RELOAD_KEY, adjustLevel, buckets, dailyStreak, emptyStats, expectedTime, formatTime, load, recordWin, reloadOnce, save, sizeForLevel, clampRange, SETTINGS_REV } from "../public/stats.js";

const game = (o = {}) => ({ puzzle: { size: 6 }, mistakes: 0, hints: 0, bestStreak: 6, elapsed: 90, kind: "libre", key: "6-1", ...o });

test("wins feed stats, hints and mistakes are only counted", () => {
  const s = emptyStats();
  recordWin(s, game({ hints: 2, mistakes: 1 }));
  recordWin(s, game({ elapsed: 60 }));
  assert.equal(s.won, 2);
  assert.equal(s.hints, 2);
  assert.equal(s.mistakes, 1);
  assert.equal(s.noHintWins, 1);
  assert.equal(s.perSize[6].best, 60);
  assert.equal(s.bestStreak, 6);
});

test("daily streak counts consecutive days and survives an open today", () => {
  const d = { "2026-12-04": {}, "2026-12-05": {}, "2026-12-06": {} };
  assert.equal(dailyStreak(d, "2026-12-06"), 3);
  assert.equal(dailyStreak({ "2026-12-04": {}, "2026-12-05": {} }, "2026-12-06"), 2);
  assert.equal(dailyStreak({ "2026-12-03": {} }, "2026-12-06"), 0);
  assert.equal(dailyStreak({ "2026-11-30": {}, "2026-12-01": {} }, "2026-12-01"), 2);
  assert.equal(dailyStreak({}, "2026-12-06"), 0);
});

test("only the first solve of a daily counts", () => {
  const s = emptyStats();
  recordWin(s, game({ kind: "diario", key: "2026-12-06", elapsed: 100 }));
  recordWin(s, game({ kind: "diario", key: "2026-12-06", elapsed: 50 }));
  assert.equal(s.daily["2026-12-06"].time, 100);
});

test("storage round trip, Xs default to on, and old saves get the new default once", () => {
  const mem = new Map();
  const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(load(st).settings.autoX, true);
  assert.equal(DEFAULT_SETTINGS.autoX, true);
  assert.equal(DEFAULT_SETTINGS.sizeMax, 12);
  mem.set("michidoku:v1", JSON.stringify({ settings: { sound: false, autoX: false } }));
  const migrated = load(st);
  assert.equal(migrated.settings.sound, false);
  assert.equal(migrated.settings.autoX, true);
  assert.equal(migrated.settings.rev, SETTINGS_REV);
  migrated.settings.autoX = false;
  save(st, migrated);
  assert.equal(load(st).settings.autoX, false, "una elección posterior se respeta");
  mem.set("michidoku:v1", "{not json");
  assert.equal(load(st).settings.sound, true);
  assert.equal(formatTime(75), "1:15");
});

test("the size range splits into fácil, medio and difícil, and the level moves with play", () => {
  assert.deepEqual(clampRange(12, 5), [5, 12]);
  assert.deepEqual(buckets(5, 12).fácil, [5, 6, 7]);
  assert.deepEqual(buckets(5, 12).medio, [8, 9]);
  assert.deepEqual(buckets(5, 12).difícil, [10, 11, 12]);
  assert.equal(sizeForLevel(6, 8, "fácil"), 6);
  assert.equal(sizeForLevel(6, 8, "difícil"), 8);
  assert.ok(expectedTime(12) > expectedTime(7));
  assert.equal(adjustLevel("fácil", game({ puzzle: { size: 6 }, mistakes: 0, hints: 0, elapsed: 8 })), "medio");
  assert.equal(adjustLevel("difícil", game({ puzzle: { size: 10 }, mistakes: 4, hints: 3, elapsed: 400 })), "medio");
  assert.equal(adjustLevel("medio", game({ puzzle: { size: 8 }, mistakes: 1, hints: 1, elapsed: expectedTime(8) })), "medio");
  const s = emptyStats();
  recordWin(s, game({ mistakes: 0, hints: 0, elapsed: 8 }));
  assert.equal(s.level, "medio");
});

test("load drops invalid saved games instead of keeping them for the next boot", () => {
  const mem = new Map();
  const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const cells = Array.from({ length: 6 }, () => Array(6).fill(0));
  mem.set("michidoku:v1", JSON.stringify({
    current: "libre",
    games: {
      libre: { size: 6, seed: 5, cells, kind: "libre", key: "libre" },
      "diario-2026-12-06": { size: 7, seed: 1, cells: [[0]] },
    },
  }));
  const data = load(st);
  assert.ok(data.games.libre);
  assert.equal(data.games["diario-2026-12-06"], undefined);
  assert.equal(data.current, "libre");
});

test("reloadOnce fires at most once per session", () => {
  const mem = new Map();
  const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  let n = 0;
  assert.equal(reloadOnce(st, () => n++), true);
  assert.equal(n, 1);
  assert.equal(st.getItem(RELOAD_KEY), "1");
  assert.equal(reloadOnce(st, () => n++), false);
  assert.equal(reloadOnce(st, () => n++), false);
  assert.equal(n, 1, "a controllerchange loop must not reload again");
});
