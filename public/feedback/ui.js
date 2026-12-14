"use strict";

(async () => {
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
    "Unforced error": "x",
  };
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
    );
  const playerDisplay = player => player.number
    ? `#${escape(player.number)} ${escape(player.name)}`
    : escape(player.name);
  const svg = (key) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[key]}</svg>`;
  const icon = (key) => `<span class="icon">${svg(key)}</span>`;
  const sideName = (side) => escape(match[side]);
  const modeNames = { rotation: "Rotation", serve: "Serving", receive: "Serve receive" };
  let match,
    started = false,
    mode = "rotation",
    editing = false,
    storageProblem = "";
  const privateBuild = document.querySelector('meta[name="tracker-deployment"]')?.content === "private";
  const session = privateBuild ? await window.PrivateTracker.initialize() : null;
  if (privateBuild && !session) return;
  try {
    match = session ? session.match || engine.createMatch() : engine.load();
    started = session ? Boolean(session.match) : engine.hasSavedMatch();
  } catch (error) {
    match = engine.createMatch();
    storageProblem = error.message;
  }

  function store(updated) {
    if (session) {
      session.persist(updated);
      match = updated;
      return;
    }
    if (!storageProblem) {
      try {
        engine.persist(updated);
      } catch (error) {
        if (error.message.includes("another tab")) throw error;
        storageProblem = error.message;
        showStorageWarning();
      }
    }
    match = updated;
  }

  function commit(change) {
    store(change());
    started = true;
    editing = false;
    render();
  }

  function showStorageWarning() {
    el("storage").classList.add("warn");
    el("storage").textContent = "Changes are unsaved";
    el("storage").title = storageProblem;
  }

  // Court orientation is local to the scorer's view.
  const orientationKey = "courtline.scoreboard." + (new URLSearchParams(location.search).get("id") || "device");
  let swapped = false;
  try { swapped = sessionStorage.getItem(orientationKey) === "swapped"; } catch {}
  function displayScore(score) {
    return swapped ? `${score.away} – ${score.home}` : `${score.home} – ${score.away}`;
  }

  function render() {
    el("welcome").hidden = started;
    el("match-navigation").hidden = !started;
    el("match-workspace").hidden = !started;
    if (storageProblem) showStorageWarning();
    if (!started) return;
    const v = engine.view(match);
    const set = match.sets.at(-1);
    el("match-detail").textContent = `${match.sample ? "Sample lineup" : "Indoor volleyball"} · Best of ${match.bestOf}`;
    el("correct-match").textContent = engine.undoKind(match) ? "Edit team names" : "Edit match setup";
    const left = swapped ? "away" : "home";
    const right = swapped ? "home" : "away";
    function teamScore(side) {
      return `<div class="team-score ${side}"><div class="team-copy"><strong>${sideName(side)}</strong></div><span class="score-number">${v.score[side]}</span></div>`;
    }
    const player = v.serving === "home" ? v.lineup[0] : v.awayLineup?.[0];
    const server = player
      ? !player.number ? escape(player.name) : player.name === `Jersey ${player.number}`
        ? `#${escape(player.number)}`
        : `#${escape(player.number)} ${escape(player.name)}`
      : sideName(v.serving);
    const serving = v.setWinner
      ? `${sideName(v.matchWinner || v.setWinner)} won the ${v.matchWinner ? "match" : "set"}`
      : `Serving · ${player ? sideName(v.serving) + " · " : ""}${server}`;
    el("scoreboard").innerHTML =
      `<div class="score-main">${teamScore(left)}<div class="set-status"><span class="set-chip">SET ${v.setNumber}</span><span class="set-small">${v.setWinner ? "Final" : `To ${v.target}`}</span><button type="button" class="swap-sides" data-action="swap-sides">Swap sides</button></div>${teamScore(right)}</div><div class="score-foot"><span class="serve-line">${icon(v.setWinner ? "check" : "ball")} ${serving}</span><span class="set-totals">Sets &nbsp;<b>${displayScore(v.wins)}</b></span></div>`;
    const compactServing = v.setWinner ? `${v.matchWinner ? "Match" : "Set"} won · ${sideName(v.matchWinner || v.setWinner)}` : `Serving · ${server}${player ? " · " + sideName(v.serving) : ""}`;
    el("compact-score").innerHTML = `<div class="compact-teams"><span class="${left}">${sideName(left)}</span><strong>${displayScore(v.score)}</strong><span class="${right}">${sideName(right)}</span></div><div class="compact-detail"><b>Set ${v.setNumber}</b><span>${compactServing}</span></div>`;
    const undo = engine.undoKind(match);
    el("undo").disabled = !undo;
    el("undo").innerHTML = `${icon("undo")}${undo ? "Undo " + (undo === "set" ? "set start" : undo) : "Undo"}`;
    el("entry-body").innerHTML = v.setWinner
      ? `<div class="complete-state"><h3>${sideName(v.matchWinner || v.setWinner)} won ${v.matchWinner ? "the match" : `set ${v.setNumber}`}.</h3><button class="primary" data-action="${v.matchWinner ? "new-match" : "next"}">${v.matchWinner ? "Start new match" : "Start next set"}</button></div>`
      : `<div class="scoring-columns">${scoringColumn(left)}${scoringColumn(right)}</div>`;
    const rows = engine.activity(set).slice(-3).reverse();
    if (rows.length) {
      const last = rows[0];
      const label = last.type === "point" ? `${escape(outcomeLabel(last.winner, last.reason, last.errorType))} · ${sideName(last.winner)}` : `${playerDisplay(last.incoming)} in, ${playerDisplay(last.outgoing)} out · ${sideName(last.side)}`;
      el("compact-score").insertAdjacentHTML("beforeend", `<div class="compact-last"><b>Last</b><span>${label}</span></div>`);
    }
    el("recent").innerHTML = rows.length
      ? activityRows(rows)
      : '<p class="empty-log">Points and substitutions will appear here.</p>';
    renderCourt();
  }

  function outcomeLabel(side, reason, errorType) {
    const fault = side === "home" ? "Their" : "Our";
    if (reason === "Opponent error" || reason === "Unforced error") return fault + " error" + (errorType ? " · " + errorType : "");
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

  function activityRows(rows, fullSet = null) {
    function jersey(player) {
      return !player.number ? escape(player.name) : player.name === `Jersey ${player.number}` ? `#${escape(player.number)}` : `#${escape(player.number)} ${escape(player.name)}`;
    }
    return `<ol class="recent-list">${rows.map((r) => {
      const sub = r.type === "substitution";
      const side = sub ? r.side : r.winner;
      const title = sub ? (r.kind === "libero" ? "Libero replacement" : "Substitution") : escape(outcomeLabel(side, r.reason, r.errorType));
      let detail = "";
      if (sub) detail = ` · ${jersey(r.incoming)} in, ${jersey(r.outgoing)} out`;
      else if (fullSet) {
        const server = r.serving === "away" && !fullSet.awayPlayers ? sideName("away") : escape(r.serverName);
        detail = ` · Serve: ${server} · R${r.rotation}`;
      }
      return `<li><span class="team-dot ${side}"></span><div class="recent-info"><strong>${title}</strong><small>${sideName(side)}${detail}</small></div><span class="log-score">${displayScore(r.score)}</span></li>`;
    }).join("")}</ol>`;
  }

  function setDraft(updated, draft) {
    const set = { ...updated.sets.at(-1) };
    if (draft) set.formationDraft = draft;
    else delete set.formationDraft;
    return { ...updated, sets: [...updated.sets.slice(0, -1), set] };
  }

  function renderMarkers(rotation) {
    const v = engine.view(match);
    const draft = editing ? match.sets.at(-1).formationDraft : null;
    const points = draft?.points || engine.formation(match, mode, rotation);
    const lineup = engine.lineupAtRotation(match, rotation);
    el("markers").innerHTML = lineup
      .map((p, i) => {
        const active = i === 0 && v.serving === "home" && !v.setWinner && rotation === v.rotation;
        return `<button type="button" data-zone="${i + 1}" ${!draft && (rotation !== v.rotation || v.setWinner) ? "disabled" : ""} class="marker${active ? " server" : ""}${draft && i === draft.zone ? " selected" : ""}" style="left:${points[i].x}%;top:${points[i].y}%" aria-label="Position ${i + 1}, number ${escape(p.number)}, ${escape(p.name)}${active ? ", serving" : ""}"><span class="shirt">${escape(p.number || p.name.split(" ").map(part => part[0]).slice(0,2).join(""))}<span class="zone-key">P${i + 1}</span>${active ? icon("ball") : ""}</span><span class="marker-name" title="${escape(p.name)}">${escape(window.courtPlayerName(p.name))}</span></button>`;
      })
      .join("");
  }

  function renderCourt() {
    const v = engine.view(match);
    const set = match.sets.at(-1);
    const saved = set.formationDraft;
    const draft = editing ? saved : null;
    const pregame = set.rallies.length === 0;
    const picker = el("preview-rotation");
    const planning = !privateBuild && pregame && mode !== "rotation";
    const rotation = draft?.rotation ?? (planning ? Number(picker.value) : v.rotation);
    picker.value = String(rotation);
    picker.disabled = Boolean(saved);
    el("formation-planner").hidden = privateBuild || !pregame || Boolean(saved);
    el("plan-formations").hidden = planning;
    el("preview-label").hidden = !planning;
    el("rotation").textContent = `Rotation ${rotation}`;
    el("court-title").lastChild.textContent = draft ? "Formation edit" : planning ? "Formation preview" : "Live court";
    el("substitute").disabled = Boolean(draft) || Boolean(v.setWinner) || rotation !== v.rotation;
    el("draft-notice").hidden = !saved;
    if (saved) {
      const description = `Rotation ${saved.rotation} · ${modeNames[saved.mode]}`;
      el("draft-notice").innerHTML = draft
        ? `<strong>Editing ${description}</strong>${draft.rotation !== v.rotation ? `<span>Live court is in Rotation ${v.rotation}.</span>` : ""}`
        : `<button class="text-button" data-action="resume-edit">${icon("pencil")}Resume Rotation ${saved.rotation} edit</button><span>${modeNames[saved.mode]}</span>`;
    }
    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.mode === mode);
      b.disabled = Boolean(draft);
    });
    el("edit-formation").hidden = mode === "rotation" || Boolean(saved) || Boolean(v.setWinner);
    el("court").classList.toggle("editing", Boolean(draft));
    el("court").classList.toggle("service-view", mode === "serve");
    el("court-footer").classList.toggle("editing", Boolean(draft));
    if (draft) {
      const lineup = engine.lineupAtRotation(match, draft.rotation);
      el("court-footer").innerHTML =
        `<div class="editor-tools"><p class="helper">Tap a player, then tap their new spot. Use the arrows for small adjustments.</p><div class="editor-toolbar"><label>Player<select id="edit-player">${lineup.map((p, i) => `<option value="${i}" ${i === draft.zone ? "selected" : ""}>P${i + 1} · ${playerDisplay(p)}</option>`).join("")}</select></label><div class="arrow-tools">${[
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
        `<span class="court-note">${icon("court")} ${sideName("home")} lineup</span>${saved ? "" : '<button class="text-button" data-action="defaults">Save as my defaults</button>'}`;
    }
    renderMarkers(rotation);
  }

  function dialog(title, body) {
    el("dialog-title").textContent = title;
    el("dialog-body").innerHTML = body;
    if (!el("dialog").open) el("dialog").showModal();
    el("dialog").scrollTop = 0;
  }
  const cancel = '<button type="button" class="standard" data-action="close">Cancel</button>';
  function chooseError(winner) {
    const serving = engine.view(match).serving;
    const choices = engine.errorTypes.filter(type => type !== "Serving" || serving !== winner);
    const buttons = choices.map(type => `<button type="button" class="standard" data-winner="${winner}" data-reason="Unforced error" data-error-type="${type}">${type}</button>`).join("");
    dialog(outcomeLabel(winner, "Unforced error"), `<p>Choose the error to award a point to <strong>${sideName(winner)}</strong>.</p><div class="error-choices">${buttons}</div><div class="dialog-actions">${cancel}</div>`);
  }
  function teamFields(home, away) {
    return `<div class="form-row"><label>Home team<input name="home" value="${escape(home)}" required maxlength="48"></label><label>Away team<input name="away" value="${escape(away)}" required maxlength="48"></label></div>`;
  }

  function editTeamNames() {
    dialog("Edit team names", `<form id="names-form">${teamFields(match.home, match.away)}<p class="error" role="alert"></p><div class="dialog-actions">${cancel}<button class="primary" type="submit">Save names</button></div></form>`);
    el("names-form").onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      try {
        commit(() => engine.renameTeams(match, data.get("home"), data.get("away")));
        el("dialog").close();
        announce("Team names updated.");
      } catch (error) {
        formError(error);
      }
    };
  }

  function teamPlayers(side, includeMatch, home = match.home) {
    const players = new Map();
    function add(player) { players.set(engine.playerKey(player), player); }
    if (side === "home") {
      const roster = window.TeamRoster.teams().find(team => team.name === home);
      const personal = window.TeamRoster.players();
      if (roster) roster.players.forEach(player => {
        const custom = personal.find(p => p.name.trim().toLowerCase() === player.name.trim().toLowerCase());
        add(custom ?? player);
      });
      else personal.forEach(add);
    }
    if (includeMatch) {
      for (const set of match.sets) {
        if (side === "home") [...(set.bench ?? []), ...(set.liberos ?? [])].forEach(add);
        (side === "home" ? set.players : set.awayPlayers || []).forEach(add);
        set.substitutions.filter(sub => (sub.side ?? "home") === side).forEach(sub => add(sub.player));
      }
    }
    return Array.from(players.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  function playerPicker(container, label, choices, initial = {}, rosterOnly = false) {
    container.replaceChildren();
    const manual = document.createElement("div");
    manual.className = "manual-player";
    manual.innerHTML = '<input inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2" placeholder="#"><input maxlength="48" placeholder="Player name">';
    const [number, name] = manual.children;
    number.setAttribute("aria-label", label + " jersey number");
    name.setAttribute("aria-label", label + " player name");
    number.value = initial.number || "";
    name.value = initial.name || "";
    const select = document.createElement("select");
    if (choices.length || rosterOnly) {
      select.setAttribute("aria-label", label);
      select.required = true;
      select.add(new Option("Choose a player", ""));
      for (const player of choices) select.add(new Option(player.number ? `#${player.number} · ${player.name}` : player.name, engine.playerKey(player)));
      if (!rosterOnly || (initial.name && !choices.some(p => p.name === initial.name))) select.add(new Option("Enter another player…", "manual"));
      const selected = choices.find(p => p.number === initial.number && p.name === initial.name);
      select.value = selected ? engine.playerKey(selected) : (initial.number || initial.name ? "manual" : "");
      container.append(select);
    }
    function update() {
      manual.hidden = (choices.length > 0 || rosterOnly) && select.value !== "manual";
      number.disabled = name.disabled = manual.hidden;
      number.required = false;
    }
    select.onchange = update;
    update();
    container.append(manual);
    return () => manual.hidden
      ? choices.find(p => engine.playerKey(p) === select.value) || {}
      : { number: number.value, name: name.value };
  }

  const playerLabel = (player, name = player.name) => (player.number ? "#" + player.number + " · " : "") + name;
  function setup(intent, plan = null) {
    const next = intent === "next";
    const correcting = intent === "correct";
    const replacing = started && intent === "new";
    const set = match.sets.at(-1);
    const v = engine.view(match);
    const first = next ? (set.firstServe === "home" ? "away" : "home") : correcting ? set.firstServe : "home";
    const reuseHome = next || correcting || (replacing && !match.sample);
    const players = plan?.starters ?? (reuseHome ? set.players : Array.from({ length: 6 }, () => ({})));
    const teams = next
      ? ""
      : `${teamFields(plan?.team ?? match.home, correcting ? match.away : "")}<label>Match format<select name="bestOf"><option value="3">Best of 3 sets</option><option value="5" ${match.bestOf === 5 ? "selected" : ""}>Best of 5 sets</option></select></label>`;
    const awayFields = Array.from(
      { length: 6 },
      (_, i) =>
        `<label>P${i + 1}<input aria-label="Away position ${i + 1} jersey number" name="away${i}" value="${escape(next || correcting ? set.awayPlayers?.[i]?.number : "")}" maxlength="2" pattern="[0-9]{1,2}" inputmode="numeric"></label>`,
    ).join("");
    dialog(
      next ? `Set ${v.setNumber + 1} setup` : correcting ? "Edit match setup" : replacing ? "Start new match" : "Set up match",
      `<form id="setup-form">${teams}<label>Who serves first?<select name="firstServe"><option value="home">Us</option><option value="away" ${first === "away" ? "selected" : ""}>Them</option></select></label><fieldset><legend>Starting lineup</legend><p class="helper roster-help">Tap a position, then choose a player.</p><button type="button" class="text-button" data-roster-editor>Manage roster</button><div class="setup-net">Net</div><div id="starting-six"></div><strong>Set liberos (optional)</strong><div id="set-liberos"></div></fieldset><details class="opponent"><summary>Opponent serving order (optional)</summary><p class="helper">Enter all six jersey numbers to track the opponent’s server.</p><div class="opponent-fields">${awayFields}</div></details>${replacing && !session ? '<label class="confirm-row"><input type="checkbox" required>Replace the current match and its history on this device.</label>' : ""}<p class="error" role="alert"></p><div class="dialog-actions">${cancel}<button class="primary" type="submit">${next ? "Start set" : correcting ? "Save setup" : replacing ? "Start new match" : "Start match"}</button></div></form>`,
    );
    const form = el("setup-form");
    let starters = players.slice();
    let liberos = (plan?.liberos ?? (reuseHome ? set.liberos : []) ?? []).slice();
    let bench = (plan?.bench ?? (reuseHome ? set.bench : []) ?? []).slice();
    const available = window.TeamRoster.teams();
    const homeField = form.elements.home;
    if (homeField && available.length && !correcting && (!plan || available.some(team => team.name === plan.team))) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Club team");
      for (const team of available) select.add(new Option(team.name, team.name));
      const selected = available.find(team => team.name === homeField.value) ?? available[0];
      select.value = homeField.value = selected.name;
      homeField.readOnly = true;
      homeField.parentElement.after(select);
      select.onchange = () => {
        homeField.value = select.value;
        drawStarters(true);
      };
    }
    function drawStarters(clear = false) {
      if (clear === true) {
        starters = Array.from({ length: 6 }, () => ({}));
        liberos = [];
        bench = [];
        plan = null;
      }
      const home = homeField?.value ?? match.home;
      const roster = teamPlayers("home", (next || correcting) && !match.sample, home);
      const choices = new Map([...bench, ...liberos.filter(p => p?.name), ...roster].map(p => [engine.playerKey(p), p]));
      const assigned = [...starters, ...liberos].filter(Boolean).map(engine.playerKey);
      function spot(container, label, group, index) {
        const player = group[index];
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label + " · " + (player?.name ? playerLabel(player, window.courtPlayerName(player.name)) : "Choose player");
        button.onclick = () => window.pickCourtPlayer({
          title: label, manual: !available.some(team => team.name === home), clear: Boolean(player?.name),
          choices: [...choices.values()].filter(p => !assigned.includes(engine.playerKey(p)))
            .map(p => ({ player: p, label: playerLabel(p) })),
          select: incoming => {
            group[index] = incoming || {};
            if (player?.name && !bench.some(p => engine.playerKey(p) === engine.playerKey(player))) bench.push(player);
            drawStarters();
            Array.from(container.children).find(b => b.textContent.startsWith(label + " ·"))?.focus();
          },
        });
        container.append(button);
      }
      const court = el("starting-six");
      court.replaceChildren();
      for (const index of [3, 2, 1, 4, 5, 0]) spot(court, "P" + (index + 1), starters, index);
      const group = el("set-liberos");
      group.replaceChildren();
      for (const index of [0, 1]) spot(group, "Libero " + (index + 1), liberos, index);
    }
    drawStarters();
    form.addEventListener("roster-saved", drawStarters);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const players = starters;
      const awayPlayers = Array.from({ length: 6 }, (_, i) => ({ number: data.get("away" + i) }));
      const options = {
        players,
        firstServe: data.get("firstServe"),
        awayPlayers: awayPlayers.some((p) => p.number) ? awayPlayers : null,
      };
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        if (!next && !correcting) options.formations = { ...await window.FormationDefaults.forNewMatch(replacing), ...plan?.formations };
        if (!el("dialog").open || !form.isConnected) return;
        const updated = next ? engine.nextSet(match, options) : engine.createMatch({
          ...options, home: data.get("home"), away: data.get("away"), bestOf: data.get("bestOf"),
        });
        const currentSet = updated.sets.at(-1);
        currentSet.liberos = liberos.filter(p => p?.name);
        currentSet.bench = bench.filter(p => p?.name);
        const keys = [...currentSet.players, ...currentSet.liberos].map(engine.playerKey);
        if (new Set(keys).size !== keys.length) throw Error("Choose a different player for each position and libero.");
        if (correcting) {
          updated.sets[0].formations = set.formations;
          if (set.formationDraft) updated.sets[0].formationDraft = set.formationDraft;
        }
        if (session && replacing) {
          session.separate(updated);
          return;
        }
        commit(() => updated);
        mode = "rotation";
        render();
        el("dialog").close();
        el("main").focus();
        announce(next ? "Next set started." : "Match setup saved.");
      } catch (error) {
        if (form.isConnected) form.querySelector(".error").textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
  }
  function chooseReplacement(zone) {
    const v = engine.view(match);
    const set = match.sets.at(-1);
    const leaving = v.lineup[zone - 1];
    const liberos = new Set((set.liberos ?? []).map(engine.playerKey));
    const active = new Set(v.lineup.map(engine.playerKey));
    const lastEntry = liberos.has(engine.playerKey(leaving)) && engine.activity(set).reverse().find(row =>
      row.side === "home" && row.incoming && engine.playerKey(row.incoming) === engine.playerKey(leaving));
    const returning = lastEntry && engine.playerKey(lastEntry.outgoing);
    const canEnter = p => !liberos.has(engine.playerKey(p)) || ([1,5,6].includes(zone) &&
      !v.lineup.some((current, index) => index !== zone - 1 && liberos.has(engine.playerKey(current))));
    const choices = teamPlayers("home", true).filter(p => !active.has(engine.playerKey(p)) && canEnter(p))
      .sort((a, b) => Number(engine.playerKey(b) === returning) - Number(engine.playerKey(a) === returning));
    window.pickCourtPlayer({
      title: "Replace " + playerLabel(leaving),
      manual: !window.TeamRoster.teams().some(team => team.name === match.home),
      choices: choices.map(player => ({
        player, label: playerLabel(player) + (liberos.has(engine.playerKey(player)) ? " · Libero" : engine.playerKey(player) === returning ? " · Return" : ""),
      })),
      select: player => {
        try {
          commit(() => engine.substitute(match, zone, player));
          announce(player.name + " in for " + leaving.name + ".");
        } catch (error) { dialog("Substitution", "<p>" + escape(error.message) + "</p>" + cancel); }
      },
    });
  }
  function substitution() {
    const v = engine.view(match);
    const teamField = v.awayLineup
      ? `<label>Team<select name="side"><option value="home">${sideName("home")}</option><option value="away">${sideName("away")}</option></select></label>`
      : "";
    function options(lineup) {
      return lineup.map((p, i) => `<option value="${i + 1}">P${i + 1} · ${playerDisplay(p)}</option>`).join("");
    }
    dialog(
      "Substitute a player",
      `<form id="sub-form">${teamField}<label>Player leaving<select name="zone">${options(v.lineup)}</select></label><div><strong>Player entering</strong><div id="incoming-player"></div></div><p class="error" role="alert"></p><div class="dialog-actions">${cancel}<button class="primary" type="submit">Save substitution</button></div></form>`,
    );
    const form = el("sub-form");
    let incoming;
    function drawSubstitution() {
      const side = form.elements.side?.value || "home";
      const lineup = side === "home" ? v.lineup : v.awayLineup;
      form.elements.zone.innerHTML = options(lineup);
      const active = new Set(lineup.map(engine.playerKey));
      const bench = teamPlayers(side, true).filter(p => !active.has(engine.playerKey(p)));
      incoming = playerPicker(el("incoming-player"), "Player entering", bench, {}, side === "home" && window.TeamRoster.teams().some(team => team.name === match.home));
    }
    drawSubstitution();
    form.elements.side?.addEventListener("change", drawSubstitution);
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(form);
      try {
        const side = data.get("side") || "home";
        const player = incoming();
        const lineup = side === "home" ? v.lineup : v.awayLineup;
        if (lineup.some(p => engine.playerKey(p) === engine.playerKey(player))) {
          throw Error("Choose a player who is off the court.");
        }
        commit(() => engine.substitute(match, Number(data.get("zone")), player, side));
        el("dialog").close();
        announce("Substitution saved.");
      } catch (error) {
        formError(error);
      }
    };
  }
  function showLog() {
    dialog(
      "Match log",
      match.sets
        .slice()
        .reverse()
        .map((s) => {
          const rows = engine.activity(s).reverse();
          const regular = s.substitutions.filter(sub => sub.kind !== "libero").length;
          const replacements = s.substitutions.length - regular;
          return `<section class="log-group"><h3>Set ${s.number} · ${s.rallies.length} ${s.rallies.length === 1 ? "rally" : "rallies"} · ${regular} ${regular === 1 ? "substitution" : "substitutions"} · ${replacements} libero replacements</h3>${rows.length ? activityRows(rows, s) : '<p class="empty-log">No activity yet.</p>'}</section>`;
        })
        .join(""),
    );
  }
  function saveDefaults() {
    const { revision } = window.FormationDefaults.current();
    const formations = {};
    for (let r = 1; r <= 6; r++) {
      for (const phase of ["serve", "receive"]) formations[`${r}-${phase}`] = engine.formation(match, phase, r);
    }
    dialog("Save formation defaults", `<form id="defaults-form"><p>Use all six serving and six serve-receive layouts from set ${match.sets.at(-1).number} for future matches. Players follow their starting lineup positions.</p>
      ${revision ? "<p>This replaces your previously saved defaults.</p>" : ""}
      <p class="error" role="alert"></p><div class="dialog-actions">${cancel}<button class="primary" type="submit">Save defaults</button></div></form>`);
    const form = el("defaults-form");
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      button.textContent = "Saving…";
      try {
        await window.FormationDefaults.save(formations, revision);
        if (form.isConnected && el("dialog").open) {
          el("dialog").close();
          el("court-footer").querySelector('[data-action="defaults"]').textContent = "Defaults saved";
        }
        announce("Formation defaults saved for future matches.");
      } catch (error) {
        form.querySelector(".error").textContent = error.message;
      } finally {
        button.disabled = false;
        button.textContent = "Save defaults";
      }
    };
  }
  function formError(error) {
    el("dialog-body").querySelector(".error").textContent = error.message;
  }
  function announce(message) {
    el("notice").textContent = message;
  }
  const actions = {
    "match-options": () => {
      const toggle = document.querySelector(".match-options-toggle");
      toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true"));
    },
    "swap-sides": () => {
      swapped = !swapped;
      try { sessionStorage.setItem(orientationKey, swapped ? "swapped" : "normal"); } catch {}
      render();
      el("scoreboard").querySelector(".swap-sides").focus({ preventScroll: true });
      announce("Scoreboard sides swapped.");
    },
    setup: () => setup("initial"),
    sample: () => {
      commit(() => ({ ...engine.createMatch(), sample: true }));
      el("main").focus();
      announce("Sample lineup started.");
    },
    "new-match": () => setup("new"),
    correct: () => engine.undoKind(match) ? editTeamNames() : setup("correct"),
    next: () => setup("next"),
    sub: substitution,
    defaults: saveDefaults,
    report: () => showMatchReport(match, dialog, escape),
    log: showLog,
    close: () => el("dialog").close(),
    undo: () => {
      const kind = engine.undoKind(match);
      commit(() => engine.undo(match));
      announce(kind === "set" ? "Returned to the previous set." : `${kind === "point" ? "Point" : "Substitution"} undone.`);
    },
    plan: () => {
      mode = match.sets.at(-1).firstServe === "home" ? "serve" : "receive";
      renderCourt();
      el("preview-rotation").focus();
    },
    edit: () => {
      const rotation = Number(el("preview-rotation").value);
      store(setDraft(match, { rotation, mode, points: engine.formation(match, mode, rotation), zone: 0 }));
      editing = true;
      renderCourt();
      el("markers").querySelector(".selected").focus({ preventScroll: true });
    },
    "resume-edit": () => {
      mode = match.sets.at(-1).formationDraft.mode;
      editing = true;
      renderCourt();
      el("markers").querySelector(".selected").focus({ preventScroll: true });
    },
    "cancel-edit": () => {
      commit(() => setDraft(match, null));
      focusCourtControls();
    },
    "save-edit": () => {
      const draft = match.sets.at(-1).formationDraft;
      commit(() => setDraft(engine.saveFormation(match, draft.mode, draft.points, draft.rotation), null));
      focusCourtControls();
      announce(`Rotation ${draft.rotation} · ${modeNames[draft.mode]} saved.`);
    },
  };
  function focusCourtControls() {
    const target = el("edit-formation").hidden ? document.querySelector('[data-mode][aria-pressed="true"]') : el("edit-formation");
    target.focus();
  }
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
        if (d.reason === "Unforced error" && !d.errorType) {
          chooseError(d.winner);
          return;
        }
        commit(() => engine.record(match, d.winner, d.reason, d.errorType));
        if (d.errorType) el("dialog").close();
        const v = engine.view(match);
        announce(`Point to ${match[d.winner]}. ${v.score.home} to ${v.score.away}.`);
        const focus = el("entry-body").querySelector(`[data-winner="${d.winner}"][data-reason="${d.reason}"]`) || el("undo");
        focus?.focus({ preventScroll: true });
      }
      if (d.nudge && editing) {
        const draft = match.sets.at(-1).formationDraft;
        const point = draft.points[draft.zone];
        const [dx, dy] = { up: [0, -2], down: [0, 2], left: [-2, 0], right: [2, 0] }[d.nudge];
        move(point.x + dx, point.y + dy);
      }
    } catch (error) {
      dialog("Match update", `<p class="dialog-copy">${escape(error.message)}</p>`);
    }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "preview-rotation") renderCourt();
    if (e.target.id === "edit-player") {
      changeDraft({ zone: Number(e.target.value) });
    }
  });
  function changeDraft(changes) {
    const draft = match.sets.at(-1).formationDraft;
    try {
      store(setDraft(match, { ...draft, ...changes }));
      el("edit-player").value = String(match.sets.at(-1).formationDraft.zone);
      renderMarkers(draft.rotation);
    } catch (error) {
      dialog("Match update", `<p class="dialog-copy">${escape(error.message)}</p>`);
    }
  }

  function move(x, y) {
    const draft = match.sets.at(-1).formationDraft;
    const points = draft.points.slice();
    points[draft.zone] = {
      x: Math.round(Math.max(6, Math.min(94, x))),
      y: Math.round(Math.max(8, Math.min(94, y))),
    };
    changeDraft({ points });
  }
  el("court").addEventListener("click", (e) => {
    const marker = e.target.closest("[data-zone]");
    if (marker) {
      const zone = Number(marker.dataset.zone);
      if (editing) {
        changeDraft({ zone: zone - 1 });
        el("markers").querySelector(".selected")?.focus({ preventScroll: true });
      } else chooseReplacement(zone);
      return;
    }
    if (!editing) return;
    const r = el("court").getBoundingClientRect();
    move(((e.clientX - r.left) * 100) / r.width, ((e.clientY - r.top) * 100) / r.height);
  });
  document.querySelectorAll("[data-icon]").forEach((x) => (x.innerHTML = svg(x.dataset.icon)));
  new IntersectionObserver(([entry]) => {
    el("compact-score").hidden = entry.isIntersecting || entry.boundingClientRect.bottom > 0;
  }).observe(el("scoreboard"));
  render();
  if (session && started && new URL(location.href).searchParams.has("report")) actions.report();
  if (session && !started) {
    const launch = new URL(location.href);
    const sample = launch.searchParams.has("sample");
    const configure = launch.searchParams.has("setup");
    if (sample || configure || launch.searchParams.has("plan")) {
      launch.searchParams.delete("sample");
      launch.searchParams.delete("setup");
      history.replaceState(null, "", launch);
      if (sample) actions.sample();
      else if (launch.searchParams.has("plan")) {
        try {
          const team = launch.searchParams.get("team");
          const response = await fetch("/api/rotation-plans/" + encodeURIComponent(team), { cache: "no-store" });
          if (!response.ok) throw Error("Could not load this team plan.");
          const state = await response.json();
          const item = state.plans.find(p => p.id === launch.searchParams.get("plan"));
          if (!item) throw Error("This saved plan is unavailable.");
          const plan = item.plan;
          const roster = state.roster ?? [];
          const player = name => {
            const key = name.toLowerCase();
            const exact = roster.find(p => p.name.toLowerCase() === key);
            const aliases = roster.filter(p => p.name.toLowerCase().startsWith(key + " "));
            return exact ?? (aliases.length === 1 ? aliases[0] : { name, number: "" });
          };
          const reserves = plan.version === 2 ? plan.substitutions.map(sub => sub.incoming) :
            [plan.setterSub, plan.ds, plan.outside].filter(Boolean);
          setup("initial", {
            team: state.teamName ?? team, starters: plan.starters.map(player),
            liberos: (plan.liberos?.map(entry => entry.player) ?? [plan.libero].filter(Boolean)).map(player),
            bench: [...new Set([...reserves, ...roster.map(p => p.name)])].map(player), formations: plan.formations,
          });
        } catch (error) { dialog("Lineup Planner", "<p>" + escape(error.message) + "</p>" + cancel); }
      } else setup("initial");
    }
  }
})();
