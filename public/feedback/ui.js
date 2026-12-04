"use strict";

(() => {
  const engine = window.Courtline;
  const el = (id) => document.getElementById(id);
  const paths = {
    court: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14M7 5v14m10-14v14"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".5"/><circle cx="4" cy="12" r=".5"/><circle cx="4" cy="18" r=".5"/>',
    device: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 20h8"/>',
    sliders:
      '<path d="M3 7h7m4 0h7M3 17h12m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>',
    pencil: '<path d="m4 16 11-11 4 4L8 20l-5 1 1-5Z"/><path d="m14 6 4 4"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 10-13h-7l1-7Z"/>',
    undo: '<path d="m9 5-5 5 5 5M4 10h10a6 6 0 0 1 6 6v2"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="m12 12 4-8m-4 8-9-1m9 1 5 7M8 4q0 4 4 8m1 9q2-4 0-8m7-5q-5 0-8 4"/>',
    swap: '<path d="M3 8h16l-4-4M21 16H5l4 4"/>',
    hit: '<path d="m4 18 5-5 4 2 7-11m-6 1 6-1v6"/>',
    block: '<path d="M4 8h7v7H4zM13 5h7v7h-7z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    x: '<path d="m7 7 10 10M17 7 7 17"/><circle cx="12" cy="12" r="9"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
  };
  const outcomeIcons = {
    Kill: "hit",
    Block: "block",
    Ace: "target",
    "Opponent error": "x",
    "Service error": "x",
    Other: "more",
  };
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
    );
  const svg = (key) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[key]}</svg>`;
  const icon = (key) => `<span class="icon">${svg(key)}</span>`;
  const sideName = (side) => escape(match[side]);
  const modeNames = { rotation: "Rotation", serve: "Serving", receive: "Serve receive" };
  let match,
    mode = "rotation",
    draft = null,
    zone = 0,
    storageProblem = "";
  try {
    match = engine.load();
  } catch (error) {
    match = engine.createMatch();
    storageProblem = error.message;
  }

  function commit(change) {
    const updated = change();
    if (!storageProblem) {
      try {
        engine.persist(updated);
      } catch (error) {
        if (error.message.includes("another tab")) throw error;
        storageProblem = error.message;
      }
    }
    match = updated;
    draft = null;
    render();
  }

  function render() {
    const v = engine.view(match);
    const set = match.sets.at(-1);
    el("match-detail").textContent = `Indoor volleyball · Best of ${match.bestOf}`;
    if (storageProblem) {
      el("storage").classList.add("warn");
      el("storage").textContent = "Changes are unsaved";
      el("storage").title = storageProblem;
    }
    function teamScore(side) {
      return `<div class="team-score ${side}"><div class="team-copy"><span class="team-key">${side === "home" ? "Home" : "Away"}</span><strong>${sideName(side)}</strong></div><span class="score-number">${v.score[side]}</span></div>`;
    }
    const player = v.serving === "home" ? v.lineup[0] : v.awayLineup?.[0];
    const server = player
      ? player.name === `Jersey ${player.number}`
        ? `#${escape(player.number)}`
        : `#${escape(player.number)} ${escape(player.name)}`
      : sideName(v.serving);
    const serving = v.setWinner
      ? `${sideName(v.matchWinner || v.setWinner)} won the ${v.matchWinner ? "match" : "set"}`
      : `Serving · ${player ? sideName(v.serving) + " · " : ""}${server}`;
    el("scoreboard").innerHTML =
      `<div class="score-main">${teamScore("home")}<div class="set-status"><span class="set-chip">SET ${v.setNumber}</span><span class="set-small">${v.setWinner ? "Final" : `To ${v.target}`}</span></div>${teamScore("away")}</div><div class="score-foot"><span class="serve-line">${icon(v.setWinner ? "check" : "ball")} ${serving}</span><span class="set-totals">Sets &nbsp;<b>${v.wins.home} – ${v.wins.away}</b></span></div>`;
    el("rotation").textContent = `Rotation ${v.rotation}`;
    el("undo").disabled = !set.rallies.length && !set.substitutions.length && match.sets.length === 1;
    el("entry-body").innerHTML = v.setWinner
      ? `<div class="complete-state"><h3>${sideName(v.matchWinner || v.setWinner)} won ${v.matchWinner ? "the match" : `set ${v.setNumber}`}.</h3><button class="primary" data-action="${v.matchWinner ? "setup" : "next"}">${v.matchWinner ? "New match" : "Start next set"}</button></div>`
      : `<div class="scoring-columns">${scoringColumn("home")}${scoringColumn("away")}</div>`;
    const rows = set.rallies.slice(-3).reverse();
    el("recent").innerHTML = rows.length
      ? rallyRows(rows)
      : '<p class="empty-log">The first rally will appear here.</p>';
    renderCourt();
  }

  function outcomeLabel(side, reason) {
    const fault = side === "home" ? "Their" : "Our";
    if (reason === "Opponent error") return fault + " error";
    if (reason === "Service error") return fault + " serve error";
    return reason === "Other" ? "Other point" : reason;
  }

  function scoringColumn(side) {
    const teamName = sideName(side);
    const buttons = engine.reasons(match, side).map((reason) => {
      const label = escape(outcomeLabel(side, reason));
      return `<button class="outcome" data-winner="${side}" data-reason="${escape(reason)}" aria-label="${label}, point to ${teamName}">${icon(outcomeIcons[reason])}${label}</button>`;
    });
    return `<div class="scoring-column ${side}" role="group" aria-labelledby="points-${side}"><h3 id="points-${side}"><span>Point to</span>${teamName}</h3>${buttons.join("")}</div>`;
  }

  function rallyRows(rows, full = false) {
    return `<ol class="recent-list">${rows.map((r) => `<li><span class="team-dot ${r.winner}"></span><div class="recent-info"><strong>${escape(outcomeLabel(r.winner, r.reason))}</strong><small>${sideName(r.winner)}${full ? ` · Serve: ${escape(r.serverName)} · R${r.rotation}` : ""}</small></div><span class="log-score">${r.score.home} – ${r.score.away}</span></li>`).join("")}</ol>`;
  }

  function renderMarkers() {
    const v = engine.view(match);
    const points = draft || engine.formation(match, mode);
    el("markers").innerHTML = v.lineup
      .map((p, i) => {
        const active = i === 0 && v.serving === "home" && !v.setWinner;
        return `<div class="marker${active ? " server" : ""}${draft && i === zone ? " selected" : ""}" style="left:${points[i].x}%;top:${points[i].y}%" aria-label="Zone ${i + 1}, number ${escape(p.number)}, ${escape(p.name)}${active ? ", serving" : ""}"><span class="shirt">${escape(p.number)}</span><span class="marker-name"><span class="zone-key">P${i + 1}</span> ${escape(p.name)}</span></div>`;
      })
      .join("");
  }

  function renderCourt() {
    const v = engine.view(match);
    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.mode === mode);
      b.disabled = Boolean(draft);
    });
    el("edit-formation").hidden = mode === "rotation" || Boolean(draft) || Boolean(v.setWinner);
    el("court").classList.toggle("editing", Boolean(draft));
    el("court").classList.toggle("service-view", mode === "serve");
    el("court-footer").classList.toggle("editing", Boolean(draft));
    if (draft) {
      el("court-footer").innerHTML =
        `<div class="editor-tools"><p class="helper">Choose a player, then tap the court or use the arrows to move them.</p><div class="editor-toolbar"><label>Player<select id="edit-player">${v.lineup.map((p, i) => `<option value="${i}" ${i === zone ? "selected" : ""}>P${i + 1} · #${escape(p.number)} ${escape(p.name)}</option>`).join("")}</select></label><div class="arrow-tools">${[
          ["left", "←"],
          ["up", "↑"],
          ["down", "↓"],
          ["right", "→"],
        ]
          .map(([d, s]) => `<button data-nudge="${d}" aria-label="Move ${d}">${s}</button>`)
          .join(
            "",
          )}</div></div><div class="dialog-actions"><button class="standard" data-action="cancel-edit">Cancel</button><button class="primary" data-action="save-edit">Save formation</button></div></div>`;
    } else {
      el("court-footer").innerHTML =
        `<span class="court-note">${icon("court")} ${sideName("home")} lineup</span><button class="text-button" data-action="sub" ${v.setWinner ? "disabled" : ""}>${icon("swap")}Substitute</button>`;
    }
    renderMarkers();
  }

  function dialog(title, body) {
    el("dialog-title").textContent = title;
    el("dialog-body").innerHTML = body;
    if (!el("dialog").open) el("dialog").showModal();
    el("dialog").scrollTop = 0;
  }
  const cancel = '<button type="button" class="standard" data-action="close">Cancel</button>';
  function setup(next = false) {
    const set = match.sets.at(-1);
    const v = engine.view(match);
    const played = match.sets.length > 1 || set.rallies.length || set.substitutions.length;
    const first = next ? (set.firstServe === "home" ? "away" : "home") : set.firstServe;
    const players = set.players;
    const teams = next
      ? ""
      : `<div class="form-row"><label>Home team<input name="home" value="${sideName("home")}" required maxlength="48"></label><label>Away team<input name="away" value="${sideName("away")}" required maxlength="48"></label></div><label>Match format<select name="bestOf"><option value="3">Best of 3 sets</option><option value="5" ${match.bestOf === 5 ? "selected" : ""}>Best of 5 sets</option></select></label>`;
    const playerFields = players
      .map(
        (p, i) =>
          `<span>P${i + 1}</span><input aria-label="Position ${i + 1} jersey number" name="number${i}" value="${escape(p.number)}" maxlength="2" pattern="[0-9]{1,2}" inputmode="numeric" required><input aria-label="Position ${i + 1} player name" name="name${i}" value="${escape(p.name)}" maxlength="48">`,
      )
      .join("");
    const awayFields = Array.from(
      { length: 6 },
      (_, i) =>
        `<label>P${i + 1}<input aria-label="Away position ${i + 1} jersey number" name="away${i}" value="${escape(set.awayPlayers?.[i]?.number)}" maxlength="2" pattern="[0-9]{1,2}" inputmode="numeric"></label>`,
    ).join("");
    dialog(
      next ? `Set ${v.setNumber + 1} setup` : "Match setup",
      `<form id="setup-form">${teams}<label>First serve<select name="firstServe"><option value="home">Home team</option><option value="away" ${first === "away" ? "selected" : ""}>Away team</option></select></label><fieldset><legend>Starting lineup</legend><p class="helper roster-help">Enter the six home players in court positions. P1 is right back.</p><div class="player-fields"><span class="field-head">Pos.</span><span class="field-head">Jersey</span><span class="field-head">Player name</span>${playerFields}</div></fieldset><details class="opponent"><summary>Opponent serving order (optional)</summary><p class="helper">Enter all six jersey numbers to track the opponent’s server.</p><div class="opponent-fields">${awayFields}</div></details>${!next && played ? '<label class="confirm-row"><input type="checkbox" required>Replace the current match and its rally history on this device.</label>' : ""}<p class="error" role="alert"></p><div class="dialog-actions">${cancel}<button class="primary" type="submit">${next ? "Start set" : played ? "Start new match" : "Save setup"}</button></div></form>`,
    );
    el("setup-form").onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const players = Array.from({ length: 6 }, (_, i) => ({
        name: data.get("name" + i),
        number: data.get("number" + i),
      }));
      const awayPlayers = Array.from({ length: 6 }, (_, i) => ({ number: data.get("away" + i) }));
      const options = {
        players,
        firstServe: data.get("firstServe"),
        awayPlayers: awayPlayers.some((p) => p.number) ? awayPlayers : null,
      };
      try {
        commit(() =>
          next
            ? engine.nextSet(match, options)
            : engine.createMatch({
                ...options,
                home: data.get("home"),
                away: data.get("away"),
                bestOf: data.get("bestOf"),
              }),
        );
        mode = "rotation";
        render();
        el("dialog").close();
        announce(next ? "Next set started." : "Match setup saved.");
      } catch (error) {
        formError(error);
      }
    };
  }
  function substitution() {
    const v = engine.view(match);
    const teamField = v.awayLineup
      ? `<label>Team<select name="side"><option value="home">${sideName("home")}</option><option value="away">${sideName("away")}</option></select></label>`
      : "";
    function options(lineup) {
      return lineup.map((p, i) => `<option value="${i + 1}">P${i + 1} · #${escape(p.number)} ${escape(p.name)}</option>`).join("");
    }
    dialog(
      "Substitute a player",
      `<form id="sub-form">${teamField}<label>Player leaving<select name="zone">${options(v.lineup)}</select></label><div class="form-row"><label>New jersey number<input name="number" maxlength="2" pattern="[0-9]{1,2}" inputmode="numeric" required></label><label>New player name<input name="name" maxlength="48"></label></div><p class="error" role="alert"></p><div class="dialog-actions">${cancel}<button class="primary" type="submit">Save substitution</button></div></form>`,
    );
    const form = el("sub-form");
    form.elements.side?.addEventListener("change", () => {
      form.elements.zone.innerHTML = options(form.elements.side.value === "home" ? v.lineup : v.awayLineup);
    });
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      try {
        commit(() =>
          engine.substitute(match, Number(data.get("zone")), {
            name: data.get("name"),
            number: data.get("number"),
          }, data.get("side") || "home"),
        );
        el("dialog").close();
        announce("Substitution saved.");
      } catch (error) {
        formError(error);
      }
    };
  }
  function showLog() {
    dialog(
      "Rally log",
      match.sets
        .slice()
        .reverse()
        .map(
          (s) =>
            `<section class="log-group"><h3>Set ${s.number} · ${s.rallies.length} ${s.rallies.length === 1 ? "rally" : "rallies"}</h3>${s.rallies.length ? rallyRows(s.rallies.slice().reverse(), true) : '<p class="empty-log">No rallies recorded yet.</p>'}</section>`,
        )
        .join(""),
    );
  }
  function formError(error) {
    el("dialog-body").querySelector(".error").textContent = error.message;
  }
  function announce(message) {
    el("notice").textContent = message;
  }
  const actions = {
    setup: () => setup(),
    next: () => setup(true),
    sub: substitution,
    log: showLog,
    close: () => el("dialog").close(),
    undo: () => {
      commit(() => engine.undo(match));
      announce("Last action undone.");
    },
    edit: () => {
      draft = engine.formation(match, mode);
      zone = 0;
      renderCourt();
      el("edit-player").focus();
    },
    "cancel-edit": () => {
      draft = null;
      renderCourt();
      el("edit-formation").focus();
    },
    "save-edit": () => {
      commit(() => engine.saveFormation(match, mode, draft));
      el("edit-formation").focus();
      announce("Formation saved.");
    },
  };
  document.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button || button.disabled) return;
    const d = button.dataset;
    try {
      if (d.action) actions[d.action]();
      if (d.mode) {
        mode = d.mode;
        renderCourt();
      }
      if (d.reason && d.winner) {
        commit(() => engine.record(match, d.winner, d.reason));
        const v = engine.view(match);
        announce(`Point to ${match[d.winner]}. ${v.score.home} to ${v.score.away}.`);
        const focus = document.querySelector(`[data-winner="${d.winner}"][data-reason="${d.reason}"]`) || el("undo");
        focus?.focus({ preventScroll: true });
      }
      if (d.nudge && draft) {
        const [dx, dy] = { up: [0, -2], down: [0, 2], left: [-2, 0], right: [2, 0] }[d.nudge];
        move(draft[zone].x + dx, draft[zone].y + dy);
      }
    } catch (error) {
      dialog("Match update", `<p class="dialog-copy">${escape(error.message)}</p>`);
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "edit-player") {
      zone = Number(e.target.value);
      renderMarkers();
    }
  });
  function move(x, y) {
    draft[zone] = {
      x: Math.round(Math.max(6, Math.min(94, x))),
      y: Math.round(Math.max(8, Math.min(94, y))),
    };
    renderMarkers();
  }
  el("court").addEventListener("click", (e) => {
    if (!draft) return;
    const r = el("court").getBoundingClientRect();
    move(((e.clientX - r.left) * 100) / r.width, ((e.clientY - r.top) * 100) / r.height);
  });
  document.querySelectorAll("[data-icon]").forEach((x) => (x.innerHTML = svg(x.dataset.icon)));
  render();
})();
