"use strict";

(async () => {
  const team = new URLSearchParams(location.search).get("team") || "15-black";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(team)) return;
  const endpoint = "/api/rotation-plans/" + team;
  const teamName = team.replaceAll("-", " ").toUpperCase();
  document.title = "TVVC " + teamName + " · Rotation editor";
  document.getElementById("team-title").textContent = "Edit " + teamName + " lineup";
  document.getElementById("preview-team").textContent = "TVVC / " + teamName;
  if (team !== "15-black") document.getElementById("player-link").href = "https://revenant-73.github.io/tvvc-team-rotations/team/?id=" + team;
  const form = document.getElementById("editor");
  const status = document.getElementById("editor-status");
  const roles = ["Setter 1", "Outside 1", "Middle 1", "Right Side 1", "Outside 2", "Middle 2", "Setter 2", "Libero", "DS", "Extra outside"];
  const fields = [];
  const courtSelections = [];
  let rosterNames = [];
  let revision;
  let settings, activeId, selected, plans, picker, title, system, savedSignature;
  const zone4 = document.createElement("span");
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
    settings.value = item.plan.dsFor;
    [...item.plan.starters, item.plan.setterSub, item.plan.libero, item.plan.ds, item.plan.outside]
      .forEach((name, index) => assign(fields[index], name));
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
      name = exact ?? (aliases.length === 1 ? aliases[0] : "");
      if (name && !Array.from(field.options).some(option => option.value === name)) {
        field.add(new Option(name, name));
      }
    }
    field.value = name;
  }
  function filterPlayerChoices() {
    const selected = fields.map(field => field.value);
    const assigned = new Set(selected.filter((name, index) =>
      name && (index !== 6 || system.value === "6-2")));
    fields.forEach((field, index) => {
      if (field.tagName !== "SELECT") return;
      const own = selected[index];
      const available = rosterNames.filter(name => name === own || !assigned.has(name));
      if (field.options.length !== available.length + 1 ||
          available.some((name, i) => field.options[i + 1]?.value !== name)) {
        field.replaceChildren(new Option("Choose player", ""),
          ...available.map(name => new Option(name, name)));
        field.value = own;
      }
    });
  }
  function current() {
    const names = fields.map(field => field.value.trim());
    return {
      starters: names.slice(0, 6),
      setterSub: system.value === "6-2" ? names[6] : undefined, libero: names[7], ds: names[8] || undefined, outside: names[9] || undefined, dsFor: settings.value, system: system.value,
    };
  }
  const preview = { names: {}, dsFor: "outside1" };
  function update() {
    if (system.value === "6-2" && fields[6].parentElement.hidden &&
        fields[6].value && fields.some((field, index) => index !== 6 && field.value === fields[6].value)) {
      fields[6].value = "";
    }
    filterPlayerChoices();
    courtSelections.forEach((summary, index) => {
      summary.textContent = fields[index].selectedOptions[0]?.textContent ?? "Choose player";
    });
    preview.names = Object.fromEntries(roles.map((role, index) => {
      const fullName = fields[index].value.trim();
      const first = fullName.split(" ")[0];
      const repeated = fields.some((field, i) => i !== index && field.value.startsWith(first + " "));
      return [role, fullName ? repeated ? fullName : first : role];
    }));
    preview.dsFor = settings.value;
    preview.system = system.value;
    if (system.value === "4-2") preview.names["Setter 2"] = preview.names["Right Side 1"];
    zone4.textContent = system.value === "4-2" ? "Setter 2" : "Right Side 1";
    fields[3].setAttribute("aria-label", "Position 4 – " + zone4.textContent);
    fields[6].parentElement.hidden = system.value !== "6-2";
    fields[6].required = system.value === "6-2";
    fields[8].required = settings.value !== "none";
    window.refreshRotationPreview?.();
    document.getElementById("extra").textContent = "Set 2 option. " + preview.names["Extra outside"] + " can replace either starting outside.";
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
    toolbar.append(labeled("Saved plans", picker), labeled("Plan name", title), labeled("System", system), duplicate);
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
    reserves.innerHTML = '<legend>Substitutions</legend>';
    lineup.append(starters, reserves);
    form.append(toolbar, lineup);
    roles.forEach((role, index) => {
      const label = document.createElement("label");
      if (index < 6) {
        const position = document.createElement("span");
        position.className = "position-id";
        position.textContent = "P" + (index + 1);
        label.append(position);
      }
      label.append(index === 3 ? zone4 : role);
      const input = document.createElement(rosterNames.length ? "select" : "input");
      if (input.tagName === "SELECT") {
        input.add(new Option("Choose player", ""));
        for (const name of rosterNames) input.add(new Option(name, name));
      }
      if (index < 6) input.setAttribute("aria-label", "Position " + (index + 1) + " – " + role);
      input.required = index < 8;
      input.maxLength = 36;
      if (index < 6 && input.tagName === "SELECT") {
        const summary = document.createElement("span");
        summary.className = "court-selection";
        summary.setAttribute("aria-hidden", "true");
        label.append(summary);
        courtSelections[index] = summary;
      }
      label.append(input);
      if (index >= 6) reserves.append(label);
      fields.push(input);
    });
    for (const index of [3, 2, 1, 4, 5, 0]) court.append(fields[index].parentElement);
    const dsLabel = document.createElement("label");
    dsLabel.textContent = "DS plays back row for ";
    settings = document.createElement("select");
    for (const [value, label] of [["outside1", "Outside 1"], ["outside2", "Outside 2"], ["none", "No DS substitution"]]) {
      settings.add(new Option(label, value));
    }
    dsLabel.append(settings);
    reserves.append(dsLabel);
    const save = document.createElement("button");
    save.textContent = "Save private plan";
    save.type = "submit";
    const publish = document.createElement("button");
    publish.textContent = "Publish player view";
    publish.type = "submit";
    const actions = document.createElement("div");
    actions.className = "editor-actions";
    actions.append(save, publish);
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
    window.rotationPreview = preview;
    open(plans.find(plan => plan.id === activeId) ?? plans[0] ?? {
      id: crypto.randomUUID(), title: "Season lineup", plan: { system: "6-2", starters: Array(6).fill(""), dsFor: "none" },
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
        status.textContent = "Loaded into zones 1–6. Check the role assignments before saving.";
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
