import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS, dailyStreak, emptyStats, formatTime, load, recordWin, save } from "../public/stats.js";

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

test("storage round trip and corrupt storage fall back to defaults", () => {
  const mem = new Map();
  const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(load(st).settings, DEFAULT_SETTINGS);
  const d = load(st);
  d.settings.sound = false;
  save(st, d);
  assert.equal(load(st).settings.sound, false);
  mem.set("michidoku:v1", "{not json");
  assert.equal(load(st).settings.sound, true);
  assert.equal(formatTime(75), "1:15");
});
