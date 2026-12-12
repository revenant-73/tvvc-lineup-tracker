import { plannedCourt, rotationSlots } from "./rotation-lineup.mjs";
"use strict";

(async () => {
  const team = new URLSearchParams(location.search).get("team") || "15-black";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(team)) return;
  const endpoint = "/api/rotation-plans/" + team;
  const teamName = team.replaceAll("-", " ").toUpperCase();
  document.title = "TVVC " + teamName + " · Lineup Planner";
  document.getElementById("team-title").textContent = "Lineup Planner · " + teamName;
  document.getElementById("preview-team").textContent = "TVVC / " + teamName;
  document.getElementById("player-link").href = "?team=" + team + "&view=players";
  if (new URLSearchParams(location.search).get("view") === "players") {
    document.getElementById("coach-tools").hidden = true;
    document.getElementById("player-resources").hidden = false;
    const status = document.getElementById("publication-status");
    try {
      const response = await fetch(endpoint + "/published", { cache: "no-store" });
      if (!response.ok) throw Error("This team’s player view is unavailable.");
      window.publishedRotation = await response.json();
      document.getElementById("preview").classList.add("player-view");
      document.getElementById("diagram-controls").replaceWith(document.getElementById("player-controls").content.cloneNode(true));
      await import("/rotation-viewer.js");
      document.getElementById("preview").hidden = false;
    } catch (error) {
      status.textContent = error.message;
    }
    return;
  }
  const form = document.getElementById("editor");
  const status = document.getElementById("editor-status");
  const zones = [1, 2, 3, 4, 5, 6];
  const fields = [];
  const courtSelections = [];
  let rosterNames = [];
  let formations = {};
  let revision;
  let activeId, selected, plans, picker, title, system, savedSignature, liberoList, subList, note;
  function labeled(text, control) {
    const label = document.createElement("label");
    label.append(text, control);
    return label;
  }
  function refreshList() {
    picker.replaceChildren(...plans.map(item => new Option(
      item.title + " (" + item.plan.system + ")" + (item.id === activeId ? " - published" : ""), item.id
    )));
    if (!plans.some(item => item.id === selected)) picker.add(new Option("Unsaved plan", selected));
    picker.value = selected;
  }
  function open(item) {
    selected = item.id;
    title.value = item.title;
    system.value = item.plan.system;
    const plan = item.plan.version === 2 ? item.plan : migrate(item.plan);
    plan.starters.forEach((name, index) => assign(fields[index], name));
    formations = structuredClone(plan.formations ?? {});
    note.value = plan.note ?? "";
    liberoList.replaceChildren();
    subList.replaceChildren();
    plan.liberos.forEach(addLibero);
    plan.substitutions.forEach(addSubstitution);
    refreshList();
    update();
    savedSignature = JSON.stringify([title.value, current()]);
  }
  const request = async (path, options) => {
    const response = await fetch(path, { cache: "no-store", ...options });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Could not load the lineup.");
    return data;
  };
  function assign(field, name = "") {
    if (field.tagName === "SELECT" && name) {
      const normalized = name.toLowerCase();
      const exact = rosterNames.find(player => player.toLowerCase() === normalized);
      const aliases = rosterNames.filter(player => player.toLowerCase().startsWith(normalized + " "));
      name = exact ?? (aliases.length === 1 ? aliases[0] : name);
      if (name && !Array.from(field.options).some(option => option.value === name)) {
        field.add(new Option(name, name));
      }
    }
    field.value = name;
  }
  function migrate(plan) {
    const { starters, system, setterSub, libero, ds, dsFor, outside } = plan;
    const substitutions = [];
    if (system === "6-2" && setterSub) {
      substitutions.push({ rotation: 4, incoming: setterSub, outgoing: starters[3] });
    }
    if (ds && dsFor !== "none") {
      const slot = dsFor === "outside1" ? 1 : 4;
      let previous = starters[slot];
      for (const rotation of zones) {
        const zone = (slot - rotation + 7) % 6;
        const incoming = [0, 4, 5].includes(zone) ? ds : starters[slot];
        if (incoming !== previous) {
          substitutions.push({ rotation, incoming, outgoing: previous });
          previous = incoming;
        }
      }
    }
    return {
      version: 2, system, starters, substitutions,
      liberos: libero ? [{ player: libero, replaces: [starters[2], starters[5]], servesFor: starters[5] }] : [],
      note: outside ? "Set 2 option. " + outside + " can replace either starting outside." : "",
    };
  }
  function playerField(name, value, required = true) {
    const field = document.createElement(rosterNames.length ? "select" : "input");
    field.name = name;
    field.required = required;
    field.maxLength = 36;
    if (field.tagName === "SELECT") {
      field.add(new Option(required ? "Choose player" : "Does not serve", ""));
      rosterNames.forEach(player => field.add(new Option(player, player)));
    }
    assign(field, value);
    return field;
  }
  function addRow(list, legend) {
    const row = document.createElement("fieldset");
    const heading = document.createElement("legend");
    heading.textContent = legend;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove " + legend.toLowerCase());
    remove.onclick = () => {
      row.remove();
      update();
      list.previousElementSibling.focus();
    };
    row.append(heading, remove);
    list.append(row);
    return row;
  }
  function addLibero(entry = {}) {
    const row = addRow(liberoList, "Libero");
    const player = playerField("libero", entry.player);
    const targets = document.createElement("div");
    targets.className = "libero-targets";
    targets.dataset.initial = JSON.stringify((entry.replaces ?? []).map(name => {
      const field = playerField("target", name);
      return field.value;
    }));
    const servers = document.createElement("select");
    servers.name = "servesFor";
    servers.dataset.initial = playerField("target", entry.servesFor).value;
    const targetLabel = document.createElement("strong");
    targetLabel.textContent = "Replaces in the back row";
    row.append(labeled("Player", player), targetLabel, targets, labeled("Serves for", servers));
    return player;
  }
  function addSubstitution(entry = {}) {
    const row = addRow(subList, "Substitution");
    const rotation = document.createElement("select");
    rotation.name = "rotation";
    zones.forEach(zone => rotation.add(new Option("Rotation " + zone, zone)));
    rotation.value = entry.rotation ?? 1;
    const incoming = playerField("incoming", entry.incoming);
    row.append(labeled("Rotation", rotation), labeled("Player entering", incoming),
      labeled("Player leaving", playerField("outgoing", entry.outgoing)));
    return incoming;
  }
  function fieldValue(row, name) {
    return row.querySelector('[name="' + name + '"]').value.trim();
  }
  function current() {
    return {
      version: 2, system: system.value, starters: fields.map(field => field.value.trim()),
      liberos: Array.from(liberoList.children, row => ({
        player: fieldValue(row, "libero"),
        replaces: Array.from(row.querySelectorAll("input:checked"), input => input.value),
        servesFor: fieldValue(row, "servesFor") || undefined,
      })),
      substitutions: Array.from(subList.children, row => ({
        rotation: Number(fieldValue(row, "rotation")),
        incoming: fieldValue(row, "incoming"), outgoing: fieldValue(row, "outgoing"),
      })),
      formations, note: note.value.trim(),
    };
  }
  const preview = {};
  function update() {
    const draft = current();
    const targets = [...new Set([...draft.starters, ...draft.substitutions.map(sub => sub.incoming)].filter(Boolean))];
    Array.from(liberoList.children).forEach((row, index) => {
      const container = row.querySelector(".libero-targets");
      const servers = row.querySelector("select[name=servesFor]");
      const selected = JSON.parse(container.dataset.initial ?? "null") ?? draft.liberos[index].replaces;
      const serving = servers.dataset.initial ?? servers.value;
      const choices = [...new Set([...targets, ...selected])];
      if (JSON.stringify(choices) !== container.dataset.choices || container.dataset.initial !== undefined) {
        container.replaceChildren(...choices.map(name => {
          const input = document.createElement("input");
          input.type = "checkbox";
          input.value = name;
          input.checked = selected.includes(name);
          return labeled(name, input);
        }));
        container.dataset.choices = JSON.stringify(choices);
      }
      if (JSON.stringify(selected) !== servers.dataset.choices || servers.dataset.initial !== undefined) {
        servers.replaceChildren(new Option("Does not serve", ""), ...selected.map(name => new Option(name, name)));
        servers.value = selected.includes(serving) ? serving : "";
        servers.dataset.choices = JSON.stringify(selected);
      }
      delete container.dataset.initial;
      delete servers.dataset.initial;
    });
    liberoList.previousElementSibling.disabled = liberoList.children.length >= 2;
    courtSelections.forEach((summary, index) => {
      summary.textContent = "P" + (index + 1) + " · " + (window.courtPlayerName(fields[index].value) || "Choose player");
    });
    const plan = current();
    plan.starters = plan.starters.map((name, index) => name || "P" + (index + 1));
    const completeSubs = plan.substitutions.filter(sub => sub.incoming && sub.outgoing);
    let slots;
    let message = "";
    try {
      slots = rotationSlots({ ...plan, substitutions: completeSubs });
    } catch (error) {
      slots = rotationSlots({ ...plan, substitutions: [] });
      message = error.message + " Preview shows the starting six and libero assignments.";
    }
    preview.system = plan.system;
    preview.formations = formations;
    preview.slots = slots;
    preview.court = (rotation, mode) => plannedCourt(plan, slots, rotation, mode === "serve");
    preview.note = message || plan.note;
    window.refreshRotationPreview?.();
  }
  try {
    const state = await request(endpoint);
    revision = state.revision;
    rosterNames = (state.roster ?? []).map(player => player.name);
    plans = state.plans;
    activeId = state.activeId;
    picker = document.createElement("select");
    picker.setAttribute("aria-label", "Saved plans");
    picker.onchange = () => {
      const next = plans.find(item => item.id === picker.value);
      if (!next) return;
      if (savedSignature !== JSON.stringify([title.value, current()]) &&
          !confirm("Switch plans and discard unsaved changes?")) {
        picker.value = selected;
        return;
      }
      open(next);
    };
    title = document.createElement("input");
    title.setAttribute("aria-label", "Plan name");
    title.required = true;
    title.maxLength = 36;
    system = document.createElement("select");
    system.setAttribute("aria-label", "System");
    for (const mode of ["5-1", "4-2", "6-2"]) system.add(new Option(mode, mode));
    const duplicate = document.createElement("button");
    duplicate.type = "button";
    duplicate.textContent = "Duplicate as new plan";
    duplicate.onclick = () => {
      selected = crypto.randomUUID();
      title.value = title.value.slice(0, 30) + " copy";
      refreshList();
      status.textContent = "New draft ready to edit.";
    };
    const toolbar = document.createElement("div");
    toolbar.className = "plan-toolbar";
    const create = document.createElement("button");
    create.type = "button";
    create.textContent = "Create lineup";
    create.onclick = () => {
      if (savedSignature !== JSON.stringify([title.value, current()]) && !confirm("Discard unsaved changes?")) return;
      open({ id: crypto.randomUUID(), title: "New lineup", plan: {
        version: 2, system: system.value, starters: Array(6).fill(""), liberos: [], substitutions: [],
      } });
      title.focus();
      title.select();
    };
    toolbar.append(create, labeled("Saved plans", picker), labeled("Plan name", title), labeled("System", system), duplicate);
    const lineup = document.createElement("div");
    lineup.className = "editor-lineup";
    const starters = document.createElement("fieldset");
    starters.className = "starter-group";
    starters.innerHTML = '<legend>Starting six</legend><div class="court-net" aria-hidden="true">Net</div>';
    const court = document.createElement("div");
    court.className = "starter-court";
    starters.append(court);
    const reserves = document.createElement("fieldset");
    reserves.className = "lineup-reserves";
    reserves.innerHTML = '<legend>Libero assignments</legend><p>Choose who each libero replaces in the back row. If both are eligible in the same rotation, the first available back-row spot in serving order takes priority.</p>';
    const addLiberoButton = document.createElement("button");
    addLiberoButton.type = "button";
    addLiberoButton.textContent = "Add libero";
    addLiberoButton.onclick = () => { const field = addLibero(); update(); field.focus(); };
    liberoList = document.createElement("div");
    reserves.append(addLiberoButton, liberoList);
    lineup.append(starters, reserves);
    form.append(toolbar, lineup);
    zones.forEach(zone => {
      const input = playerField("starter");
      input.setAttribute("aria-label", "Starting position " + zone);
      const label = document.createElement("div");
      const spot = document.createElement("button");
      spot.type = "button";
      spot.className = "court-selection";
      spot.onclick = () => {
        const plan = current();
        const used = new Set([...plan.starters, ...plan.liberos.map(entry => entry.player)]);
        window.pickCourtPlayer({
          title: "Starting position " + zone,
          choices: rosterNames.filter(name => !used.has(name)).map(name => ({ player: { name }, label: name })),
          manual: rosterNames.length === 0,
          clear: Boolean(input.value),
          select: player => { assign(input, player?.name ?? ""); update(); },
        });
      };
      input.hidden = true;
      input.required = false;
      label.replaceChildren(input, spot);
      courtSelections[zone - 1] = spot;
      fields.push(input);
    });
    for (const index of [3, 2, 1, 4, 5, 0]) court.append(fields[index].parentElement);
    const plannedSubs = document.createElement("fieldset");
    plannedSubs.className = "planned-subs";
    plannedSubs.innerHTML = '<legend>Planned substitutions</legend><p>Choose when a player enters and who leaves. Add a return substitution when a player comes back in. Moves in the same rotation are applied in the order shown.</p>';
    const addSubButton = document.createElement("button");
    addSubButton.type = "button";
    addSubButton.textContent = "Add substitution";
    addSubButton.onclick = () => { const field = addSubstitution(); update(); field.focus(); };
    subList = document.createElement("div");
    plannedSubs.append(addSubButton, subList);
    note = document.createElement("input");
    note.maxLength = 160;
    form.append(plannedSubs, labeled("Private plan note", note));
    const save = document.createElement("button");
    save.textContent = "Save private plan";
    save.type = "submit";
    const publish = document.createElement("button");
    publish.textContent = "Publish player view";
    publish.type = "submit";
    const actions = document.createElement("div");
    actions.className = "editor-actions";
    const start = document.createElement("button");
    start.type = "button";
    start.textContent = "Start match from this lineup";
    start.onclick = () => {
      if (!plans.some(item => item.id === selected) || savedSignature !== JSON.stringify([title.value, current()])) {
        status.textContent = "Save this lineup before starting a match.";
        status.scrollIntoView({ block: "center" });
        return;
      }
      const query = new URLSearchParams({ id: crypto.randomUUID(), setup: "1", team, plan: selected });
      location.assign("/match?" + query);
    };
    actions.append(save, publish, start);
    form.append(actions);
    form.oninput = update;
    form.onsubmit = async event => {
      event.preventDefault();
      const publishing = event.submitter === publish;
      save.disabled = publish.disabled = true;
      const item = { id: selected, title: title.value.trim(), plan: current() };
      try {
        const result = await request(endpoint, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision, ...item, publish: publishing }),
        });
        revision = result.revision;
        plans = [...plans.filter(plan => plan.id !== item.id), item];
        if (publishing) activeId = item.id;
        if (selected === item.id) savedSignature = JSON.stringify([item.title, item.plan]);
        refreshList();
        status.textContent = publishing ? "Role-only player view published." : "Private plan saved.";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        save.disabled = publish.disabled = false;
      }
    };
    preview.replace = (rotation, zone, displayed) => {
      const outgoing = preview.slots[rotation][(rotation + zone - 1) % 6];
      const plan = current();
      const liberos = plan.liberos.map(entry => entry.player);
      const occupied = new Set([...preview.slots[rotation], ...liberos]);
      const candidates = [...new Set([...rosterNames, ...plan.starters, ...plan.substitutions.map(sub => sub.incoming)])];
      const liberoShowing = liberos.includes(displayed);
      const choices = liberoShowing ? [{ player: { returnPlayer: true }, label: outgoing + " · Remove back-row replacement" }] :
        candidates.filter(name => name && !occupied.has(name)).map(name => ({ player: { name }, label: name }));
      if ([1,5,6].includes(zone)) liberos.forEach((name,index) => {
        if (name && name !== displayed) choices.push({
          player: { liberoIndex: index }, label: name + " · Libero for " + outgoing + " in the back row",
        });
      });
      window.pickCourtPlayer({
        title: "Rotation " + (rotation + 1) + " · Replace " + displayed, choices,
        manual: !rosterNames.length && !liberoShowing,
        select: player => {
          if (player.returnPlayer || player.liberoIndex !== undefined) {
            Array.from(liberoList.children).forEach((row,index) => {
              const target = Array.from(row.querySelectorAll('input[type="checkbox"]')).find(box => box.value === outgoing);
              if (target) target.checked = index === player.liberoIndex;
            });
          } else addSubstitution({ rotation: rotation + 1, outgoing, incoming: player.name });
          update();
        },
      });
    };
    preview.move = (key, points) => { formations[key] = points; update(); };
    window.rotationPreview = preview;
    open(plans.find(plan => plan.id === activeId) ?? plans[0] ?? {
      id: crypto.randomUUID(), title: "Season lineup", plan: { version: 2, system: "6-2", starters: Array(6).fill(""), liberos: [], substitutions: [] },
    });
    await import("/rotation-viewer.js");
    document.getElementById("preview").hidden = false;
    form.hidden = false;
    status.textContent = state.published ? "A player view is published." : "This team’s player view has not been published.";
    const { matches } = await request("/api/matches");
    if (!matches.length) return;
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Saved Tracker match");
    select.add(new Option("Choose a saved Tracker match", ""));
    for (const match of matches) select.add(new Option(match.home + " vs " + match.away, match.id));
    const load = document.createElement("button");
    load.type = "button";
    load.textContent = "Load starting six from latest set";
    load.onclick = async () => {
      if (!select.value) return;
      try {
        const { match } = await request("/api/matches/" + encodeURIComponent(select.value));
        match.sets.at(-1).players.forEach((player, index) => { assign(fields[index], player.name.slice(0, 36)); });
        update();
        status.textContent = "Loaded into zones 1–6. Check the substitution assignments before saving.";
      } catch (error) {
        status.textContent = error.message;
      }
    };
    const importMatch = document.createElement("div");
    importMatch.className = "match-import";
    importMatch.append(labeled("Saved Tracker match", select), load);
    toolbar.after(importMatch);
  } catch (error) {
    status.textContent = error.message;
  }
})();
