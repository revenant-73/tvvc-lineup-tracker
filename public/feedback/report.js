"use strict";

function summarizeRallies(sets) {
  const team = () => ({
    points: 0, earned: 0, kills: 0, blocks: 0, aces: 0,
    unforced: 0, errorsByType: Object.fromEntries([...window.Courtline.errorTypes, "Unspecified"].map(type => [type, 0])),
    serves: 0, serveWins: 0,
    receives: 0, sideouts: 0,
  });
  const teams = { home: team(), away: team() };
  const rotations = Array.from({ length: 6 }, () => ({
    won: 0, lost: 0, receives: 0, sideouts: 0, serves: 0, serveWins: 0,
  }));
  for (const set of sets) {
    for (const rally of set.rallies) {
      const won = teams[rally.winner];
      const lost = teams[rally.winner === "home" ? "away" : "home"];
      const serving = teams[rally.serving];
      const receiving = teams[rally.serving === "home" ? "away" : "home"];
      const homeWon = rally.winner === "home";
      const rotation = rotations[rally.rotation - 1];
      won.points++;
      serving.serves++;
      receiving.receives++;
      if (rally.winner === rally.serving) serving.serveWins++;
      else receiving.sideouts++;
      if (homeWon) rotation.won++;
      else rotation.lost++;
      if (rally.serving === "home") {
        rotation.serves++;
        if (homeWon) rotation.serveWins++;
      } else {
        rotation.receives++;
        if (homeWon) rotation.sideouts++;
      }
      switch (rally.reason) {
        case "Kill": won.kills++; won.earned++; break;
        case "Block": won.blocks++; won.earned++; break;
        case "Ace": won.aces++; won.earned++; break;
        default: {
          const type = rally.reason === "Service error" ? "Serving" : rally.errorType;
          lost.unforced++;
          lost.errorsByType[window.Courtline.errorTypes.includes(type) ? type : "Unspecified"]++;
        }
      }
    }
  }
  return { teams, rotations };
}

function showMatchReport(match, dialog, escape) {
  const setOptions = match.sets.map(s => `<option value="${s.number}">Set ${s.number}</option>`).join("");
  dialog("Match report", `<p class="helper">${escape(match.home)} vs ${escape(match.away)}</p>
    <label class="report-scope">Report for<select id="report-scope">
    <option value="all">Whole match</option>${setOptions}</select></label><div id="report-results"></div>`);
  const select = document.getElementById("report-scope");
  if (!window.Courtline.view(match).matchWinner) select.value = String(match.sets.at(-1).number);
  function rate(wins, total) {
    return total ? `${Math.round(100 * wins / total)}% (${wins}/${total})` : "—";
  }
  function render() {
    const sets = select.value === "all" ? match.sets : match.sets.filter(s => s.number === Number(select.value));
    const { teams, rotations } = summarizeRallies(sets);
    const { home, away } = teams;
    const results = document.getElementById("report-results");
    if (!home.points && !away.points) {
      results.innerHTML = '<p class="empty-log">Record a rally to see this report.</p>';
      return;
    }
    const rows = [
      ["Points won", "points"], ["Earned points", "earned"], ["Kills", "kills"], ["Aces", "aces"],
      ["Scoring blocks", "blocks"], ["Unforced errors", "unforced"],
    ];
    const tips = [];
    if (home.errorsByType.Serving) tips.push(`Your team missed ${home.errorsByType.Serving} of ${home.serves} serves. Review serve targets and risk on those misses.`);
    const candidates = rotations.map((r, i) => ({ ...r, number: i + 1 }))
      .filter(r => r.receives - r.sideouts >= 2)
      .sort((a, b) => (b.receives - b.sideouts) - (a.receives - a.sideouts) || a.sideouts / a.receives - b.sideouts / b.receives);
    if (candidates.length) {
      const r = candidates[0];
      tips.push(`Rotation ${r.number} won ${r.sideouts} of ${r.receives} receiving rallies. Rehearse the first attack from that rotation.`);
    }
    results.innerHTML = `
      ${tips.length ? `<section class="practice-focus"><h3>Practice focus</h3><ul>${tips.map(t => `<li>${t}</li>`).join("")}</ul></section>` : ""}
      <table class="report-table"><caption>How the points were scored</caption>
      <thead><tr><th scope="col">Measure</th><th scope="col">${escape(match.home)}</th><th scope="col">${escape(match.away)}</th></tr></thead>
      <tbody>${rows.map(([label, key]) => `<tr><th scope="row">${label}</th><td>${home[key]}</td><td>${away[key]}</td></tr>`).join("")}
      <tr><th scope="row">Won on serve</th><td>${rate(home.serveWins, home.serves)}</td><td>${rate(away.serveWins, away.serves)}</td></tr>
      <tr><th scope="row">Side-out rate</th><td>${rate(home.sideouts, home.receives)}</td><td>${rate(away.sideouts, away.receives)}</td></tr></tbody></table>
      <p class="helper">Kills, aces and scoring blocks are earned points. Every other point counts as an unforced error by the team that lost the rally.</p>
      <table class="report-table"><caption>Unforced errors by type</caption>
      <thead><tr><th scope="col">Cause</th><th scope="col">${escape(match.home)}</th><th scope="col">${escape(match.away)}</th></tr></thead>
      <tbody>${Object.keys(home.errorsByType).filter(type => type !== "Unspecified" || home.errorsByType[type] || away.errorsByType[type]).map(type =>
        `<tr><th scope="row">${type}</th><td>${home.errorsByType[type]}</td><td>${away.errorsByType[type]}</td></tr>`).join("")}</tbody></table>
      <table class="report-table rotation-report"><caption>${escape(match.home)} by rotation</caption>
      <thead><tr><th scope="col">Rotation</th><th scope="col">Won–lost</th><th scope="col">Won on serve</th><th scope="col">Side-out</th></tr></thead>
      <tbody>${rotations.map((r, i) => `<tr><th scope="row">R${i + 1}</th><td>${r.won}–${r.lost}</td><td>${rate(r.serveWins, r.serves)}</td><td>${rate(r.sideouts, r.receives)}</td></tr>`).join("")}</tbody></table>
      <p class="helper">Side-out rate is the share of receiving rallies won. Each rally counts in the rotation that started it.</p>`;
  }
  select.onchange = render;
  render();
}

if (typeof module !== "undefined") module.exports = { summarizeRallies };
