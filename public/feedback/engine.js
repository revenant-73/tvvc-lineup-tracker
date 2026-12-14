"use strict";

const Courtline = (() => {
  const storageKey = "courtline.match.v1";
  const errorTypes = Object.freeze(["Serving", "Blocking", "Attacking", "Communication", "Fault"]);
  const starters = [
    { name: "M. Rivera", number: "7" }, { name: "A. Chen", number: "12" },
    { name: "J. Brooks", number: "4" }, { name: "S. Kim", number: "9" },
    { name: "R. Davis", number: "3" }, { name: "T. Morgan", number: "15" }
  ];
  const layouts = {
    rotation: [[81, 70], [81, 23], [50, 23], [19, 23], [19, 70], [50, 70]],
    serve: [[83, 94], [76, 22], [50, 20], [24, 22], [21, 66], [52, 73]],
    receive: [[79, 70], [83, 22], [56, 22], [19, 51], [25, 77], [52, 70]]
  };
  let lastRead;

  function check(condition, message) {
    if (!condition) throw new Error(message);
  }

  function team(side) {
    check(side === "home" || side === "away", "Select a team.");
    return side;
  }

  function other(side) {
    return side === "home" ? "away" : "home";
  }

  const playerKey = player => player.number ? "#" + Number(player.number) : String(player.name || "").trim().toLowerCase();
  function roster(players) {
    check(Array.isArray(players) && players.length === 6, "Enter six players in serving order.");
    const cleaned = players.map(player => {
      const number = String(player?.number ?? "").trim();
      check(!number || /^\d{1,2}$/.test(number), "Enter a one- or two-digit jersey number when available.");
      const name = String(player?.name ?? "").trim() || (number ? `Jersey ${number}` : "");
      check(name, "Choose a player or enter a name.");
      return { number, name };
    });
    check(new Set(cleaned.map(playerKey)).size === 6, "Each player on court must be different.");
    return cleaned;
  }

  function makeSet(number, players, firstServe, awayPlayers) {
    return {
      number, players: roster(players), firstServe: team(firstServe),
      awayPlayers: awayPlayers ? roster(awayPlayers) : null,
      rallies: [], substitutions: [], formations: {}
    };
  }

  function renameTeams(match, home, away) {
    home = String(home ?? "").trim();
    away = String(away ?? "").trim();
    check(home && away, "Enter both team names.");
    return { ...match, home, away };
  }

  function createMatch({ home = "TVVC", away = "Opponent", bestOf = 3, players = starters, firstServe = "home", awayPlayers = null, formations = {} } = {}) {
    bestOf = Number(bestOf);
    check(bestOf === 3 || bestOf === 5, "Choose best of three or best of five.");
    const set = makeSet(1, players, firstServe, awayPlayers);
    set.formations = structuredClone(formations);
    return renameTeams({ version: 1, bestOf, sets: [set] }, home, away);
  }

  function target(match, set) {
    return set.number === match.bestOf ? 15 : 25;
  }

  function scoreOf(set) {
    return set.rallies.at(-1)?.score ?? { home: 0, away: 0 };
  }

  function winnerOf(match, set) {
    const { home, away } = scoreOf(set);
    if (Math.max(home, away) < target(match, set) || Math.abs(home - away) < 2) return null;
    return home > away ? "home" : "away";
  }

  function currentOrder(players, rotations) {
    const offset = rotations % 6;
    return players.slice(offset).concat(players.slice(0, offset));
  }

  function rosterSlots(set) {
    const slots = { home: set.players.slice(), away: set.awayPlayers?.slice() };
    for (const sub of set.substitutions) slots[sub.side ?? "home"][sub.slot] = sub.player;
    return slots;
  }

  function checkRotation(rotation) {
    check(Number.isInteger(rotation) && rotation >= 1 && rotation <= 6, "Choose a rotation from 1 to 6.");
  }

  function lineupAtRotation(match, rotation) {
    checkRotation(rotation);
    return currentOrder(rosterSlots(match.sets.at(-1)).home, rotation - 1);
  }

  function view(match) {
    const set = match.sets.at(-1);
    const rotations = { home: 0, away: 0 };
    let serving = set.firstServe;
    for (const rally of set.rallies) {
      if (serving !== rally.winner) rotations[rally.winner]++;
      serving = rally.winner;
    }
    const slots = rosterSlots(set);
    const lineup = currentOrder(slots.home, rotations.home);
    const awayLineup = slots.away ? currentOrder(slots.away, rotations.away) : null;
    const wins = { home: 0, away: 0 };
    for (const played of match.sets) {
      const winner = winnerOf(match, played);
      if (winner) wins[winner]++;
    }
    const needed = Math.ceil(match.bestOf / 2);
    return {
      score: { ...scoreOf(set) }, wins, serving, lineup, awayLineup,
      serverName: serving === "home" ? lineup[0].name : awayLineup?.[0].name ?? match.away,
      rotation: rotations.home % 6 + 1, awayRotation: rotations.away % 6 + 1, setNumber: set.number,
      setWinner: winnerOf(match, set), matchWinner: ["home", "away"].find(s => wins[s] >= needed) ?? null,
      target: target(match, set)
    };
  }

  function replaceSet(match, set) {
    return { ...match, sets: [...match.sets.slice(0, -1), set] };
  }

  function reasons(match, winner) {
    const set = match.sets.at(-1);
    const serving = set.rallies.at(-1)?.winner ?? set.firstServe;
    return team(winner) === serving ? ["Kill", "Block", "Ace", "Unforced error"] : ["Kill", "Block", "Unforced error"];
  }

  function record(match, winner, reason, errorType) {
    const before = view(match);
    check(!before.setWinner, "This set is complete.");
    const available = reasons(match, winner);
    const legacy = reason === "Other" || reason === "Opponent error" || (reason === "Service error" && winner !== before.serving);
    check(available.includes(reason) || legacy, "Choose an outcome available for this team.");
    if (errorType !== undefined) {
      check(reason === "Unforced error" && errorTypes.includes(errorType), "Choose an error type.");
      check(errorType !== "Serving" || winner !== before.serving, "Only the serving team can make a serving error.");
    }
    const score = { ...before.score, [winner]: before.score[winner] + 1 };
    const rally = { winner, reason, score, serving: before.serving, serverName: before.serverName, rotation: before.rotation };
    if (errorType !== undefined) rally.errorType = errorType;
    const set = match.sets.at(-1);
    return replaceSet(match, { ...set, rallies: [...set.rallies, rally] });
  }

  function substitute(match, zone, player, side = "home") {
    const before = view(match);
    check(!before.setWinner, "This set is complete.");
    check(Number.isInteger(zone) && zone >= 1 && zone <= 6, "Choose a court position.");
    const lineup = team(side) === "home" ? before.lineup : before.awayLineup;
    check(lineup, "Enter the opponent serving order to track their substitutions.");
    const players = lineup.slice();
    players[zone - 1] = player;
    const cleaned = roster(players);
    const set = match.sets.at(-1);
    // Save the starting lineup slot so the replacement follows the rotation.
    const rotation = side === "home" ? before.rotation : before.awayRotation;
    const slot = (zone - 1 + rotation - 1) % 6;
    const entry = { side, slot, player: cleaned[zone - 1], afterRally: set.rallies.length };
    const designated = side === "home" ? set.liberos ?? [] : [];
    const isLibero = p => designated.some(libero => playerKey(libero) === playerKey(p));
    if (isLibero(entry.player) || isLibero(lineup[zone - 1])) entry.kind = "libero";
    check(cleaned.filter(isLibero).length <= 1, "Only one libero can be on court.");
    if (isLibero(entry.player)) check([1, 5, 6].includes(zone), "Choose a back-row position for the libero.");
    return replaceSet(match, { ...set, substitutions: [...set.substitutions, entry] });
  }

  // Interleave substitutions at their recorded rally count. Replaying service slots
  // also recovers the outgoing player for matches saved before the activity view.
  function activity(set) {
    const events = [];
    const slots = { home: set.players.slice(), away: set.awayPlayers?.slice() };
    let nextSub = 0;
    let score = { home: 0, away: 0 };
    for (let count = 0; count <= set.rallies.length; count++) {
      if (count > 0) {
        const rally = set.rallies[count - 1];
        events.push({ type: "point", ...rally });
        score = rally.score;
      }
      while (set.substitutions[nextSub]?.afterRally === count) {
        const sub = set.substitutions[nextSub++];
        const side = sub.side ?? "home";
        events.push({ type: "substitution", ...(sub.kind ? { kind: sub.kind } : {}), side, outgoing: slots[side][sub.slot], incoming: sub.player, score });
        slots[side][sub.slot] = sub.player;
      }
    }
    return events;
  }

  function undoKind(match) {
    const set = match.sets.at(-1);
    if (set.substitutions.at(-1)?.afterRally === set.rallies.length) return "substitution";
    if (set.rallies.length) return "point";
    return match.sets.length > 1 ? "set" : null;
  }

  function undo(match) {
    const set = match.sets.at(-1);
    const kind = undoKind(match);
    if (kind === "substitution") {
      return replaceSet(match, { ...set, substitutions: set.substitutions.slice(0, -1) });
    }
    if (kind === "point") return replaceSet(match, { ...set, rallies: set.rallies.slice(0, -1) });
    if (kind === "set") return { ...match, sets: match.sets.slice(0, -1) };
    throw new Error("There is nothing to undo yet.");
  }

  function nextSet(match, options = {}) {
    const state = view(match);
    check(state.setWinner && !state.matchWinner, "The next set is unavailable.");
    const last = match.sets.at(-1);
    const set = makeSet(last.number + 1, options.players ?? last.players,
      options.firstServe ?? other(last.firstServe),
      options.awayPlayers === undefined ? last.awayPlayers : options.awayPlayers);
    set.formations = { ...last.formations };
    return { ...match, sets: [...match.sets, set] };
  }

  function formation(match, mode, rotation = view(match).rotation) {
    checkRotation(rotation);
    check(Object.hasOwn(layouts, mode), "Choose a court view.");
    const key = `${rotation}-${mode}`;
    const stored = match.sets.at(-1).formations[key];
    return stored ? stored.map(point => ({ ...point })) : layouts[mode].map(([x, y]) => ({ x, y }));
  }

  function saveFormation(match, mode, points, rotation = view(match).rotation) {
    checkRotation(rotation);
    check(["serve", "receive"].includes(mode), "Choose a serving or serve receive formation.");
    check(Array.isArray(points) && points.length === 6 && points.every(p =>
      [p?.x, p?.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100)), "Place all six players on the diagram.");
    const set = match.sets.at(-1);
    const key = `${rotation}-${mode}`;
    return replaceSet(match, { ...set, formations: { ...set.formations, [key]: points.map(({ x, y }) => ({ x, y })) } });
  }

  function load() {
    lastRead = localStorage.getItem(storageKey);
    if (lastRead === null) return createMatch();
    try {
      const match = JSON.parse(lastRead);
      check(match.version === 1 && match.sets.length > 0, "Unknown format.");
      view(match);
      return match;
    } catch {
      // A temporary match must not replace unreadable data on its first point.
      lastRead = undefined;
      throw new Error("The saved match could not be read.");
    }
  }

  function persist(match) {
    check(localStorage.getItem(storageKey) === lastRead, "This match changed in another tab. Reload to continue.");
    const snapshot = JSON.stringify(match);
    localStorage.setItem(storageKey, snapshot);
    lastRead = snapshot;
  }

  function hasSavedMatch() {
    return typeof lastRead === "string";
  }

  return {
    createMatch, renameTeams, view, record, reasons, errorTypes, activity, undoKind, undo, substitute,
    playerKey, nextSet, lineupAtRotation, formation, saveFormation, load, hasSavedMatch, persist
  };
})();

if (typeof window !== "undefined") window.Courtline = Courtline;
if (typeof module !== "undefined") module.exports = Courtline;
