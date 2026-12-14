import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Load the same classic scripts that run in the coach's browser.
const context = { window: {}, structuredClone };
for (const file of ["engine.js", "report.js"]) {
  runInNewContext(readFileSync(new URL("../public/feedback/" + file, import.meta.url), "utf8"), context);
}
const game = context.window.Courtline;

test("points, errors and opportunities reconcile by team and by the pre-rally rotation", () => {
  let match = game.createMatch({ firstServe: "away" });
  for (const [side, reason] of [
    ["home", "Service error"], ["home", "Ace"], ["away", "Unforced error"],
    ["away", "Kill"], ["home", "Block"], ["away", "Opponent error"], ["home", "Other"],
  ]) match = game.record(match, side, reason);
  const { teams: { home, away }, rotations } = context.summarizeRallies(match.sets);
  assert.deepEqual([home.points, home.earned, home.aces, home.blocks, home.unforced, home.errorsByType.Unspecified], [4, 2, 1, 1, 2, 2]);
  assert.deepEqual([away.points, away.earned, away.errorsByType.Serving, away.errorsByType.Unspecified, away.unforced], [3, 1, 1, 1, 2]);
  assert.deepEqual([home.sideouts, home.receives, home.serveWins, home.serves], [3, 4, 1, 3]);
  assert.deepEqual([rotations[0].won, rotations[0].receives, rotations[1].serveWins, rotations[1].lost], [1, 1, 1, 2]);
  assert.equal(context.summarizeRallies(game.undo(match).sets).teams.home.points, 3);
  assert.equal(context.summarizeRallies([...match.sets, ...match.sets]).teams.home.points, 8);
  assert.equal(context.summarizeRallies([]).teams.home.receives, 0);
});

test("each selected error awards one point and persists its cause to the losing team", () => {
  let match = game.createMatch({ firstServe: "away" });
  for (const type of game.errorTypes) match = game.record(match, "home", "Unforced error", type);
  const restored = JSON.parse(JSON.stringify(match));
  const { home, away } = context.summarizeRallies(restored.sets).teams;
  assert.equal(home.points, 5);
  assert.equal(home.earned, 0);
  assert.equal(away.unforced, 5);
  for (const type of game.errorTypes) assert.equal(away.errorsByType[type], 1);
  assert.equal(context.summarizeRallies(game.undo(restored).sets).teams.away.errorsByType.Fault, 0);
  assert.throws(() => game.record(match, "home", "Unforced error", "Serving"));
  assert.throws(() => game.record(match, "away", "Kill", "Attacking"));
});

test("new matches copy default coordinates without copying players or sharing later edits", () => {
  const source = game.createMatch();
  const points = game.formation(source, "receive", 4);
  points[2] = { x: 55, y: 77 };
  const formations = { "4-receive": points };
  const players = Array.from({ length: 6 }, (_, i) => ({ name: "Starter " + i, number: String(i + 10) }));
  const next = game.createMatch({ players, formations });
  points[2].x = 99;
  assert.equal(game.formation(next, "receive", 4)[2].x, 55);
  assert.equal(game.lineupAtRotation(next, 4)[0].number, "13");
  assert.equal(game.view(next).score.home, 0);
  assert.equal(Object.keys(source.sets[0].formations).length, 0);
});
