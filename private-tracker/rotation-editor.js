"use strict";

(async () => {
  const team = new URLSearchParams(location.search).get("team") || "15-black";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(team)) return;
  const endpoint = "/api/rotation-plans/" + team;
  document.getElementById("team-title").textContent = "Edit " + team.replaceAll("-", " ").toUpperCase() + " lineup";
  if (team !== "15-black") document.getElementById("player-link").href = "https://revenant-73.github.io/tvvc-team-rotations/team/?id=" + team;
  const form = document.getElementById("editor");
  const status = document.getElementById("editor-status");
  const roles = ["Setter 1", "Outside 1", "Middle 1", "Right Side 1", "Outside 2", "Middle 2", "Setter 2", "Libero", "DS", "Extra outside"];
  const fields = [];
  let revision;
  let settings, activeId, selected, plans, picker, title, system, savedSignature;
  const zone4 = document.createElement("span");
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
      const exact = [...field.options].find(option => option.value.toLowerCase() === name.toLowerCase());
      const aliases = [...field.options].filter(option => option.value.toLowerCase().startsWith(name.toLowerCase() + " "));
      name = exact?.value ?? (aliases.length === 1 ? aliases[0].value : "");
    }
    field.value = name;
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
    preview.names = Object.fromEntries(roles.map((role, index) => {
      const fullName = fields[index].value.trim();
      const first = fullName.split(" ")[0];
      const repeated = fields.some((field, i) => i !== index && field.value.startsWith(first + " "));
      return [role, fullName ? repeated ? fullName : first : role];
    }));
    preview.dsFor = settings.value;
    preview.system = system.value;
    if (system.value === "4-2") preview.names["Setter 2"] = preview.names["Right Side 1"];
    zone4.textContent = "Zone 4 - " + (system.value === "4-2" ? "Setter 2" : "Right Side 1");
    fields[6].parentElement.hidden = system.value !== "6-2";
    fields[6].required = system.value === "6-2";
    fields[8].required = settings.value !== "none";
    window.refreshRotationPreview?.();
    document.getElementById("extra").textContent = "Set 2 option. " + preview.names["Extra outside"] + " can replace either starting outside.";
  }
  try {
    const state = await request(endpoint);
    revision = state.revision;
    form.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px";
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
    form.append(picker, duplicate, title, system);
    roles.forEach((role, index) => {
      const label = document.createElement("label");
      label.textContent = index < 6 ? "Zone " + (index + 1) + " · " + role : role;
      if (index === 3) label.replaceChildren(zone4);
      const input = document.createElement(state.roster?.length ? "select" : "input");
      if (input.tagName === "SELECT") {
        input.add(new Option("Choose player", ""));
        for (const player of state.roster) input.add(new Option(player.name, player.name));
      }
      input.style.width = "100%";
      input.required = index < 8;
      input.maxLength = 36;
      label.append(input);
      form.append(label);
      fields.push(input);
    });
    const dsLabel = document.createElement("label");
    dsLabel.textContent = "DS plays back row for ";
    settings = document.createElement("select");
    for (const [value, label] of [["outside1", "Outside 1"], ["outside2", "Outside 2"], ["none", "No DS substitution"]]) {
      settings.add(new Option(label, value));
    }
    dsLabel.append(settings);
    form.append(dsLabel);
    const save = document.createElement("button");
    save.textContent = "Save private plan";
    save.type = "submit";
    const publish = document.createElement("button");
    publish.textContent = "Publish player view";
    publish.type = "submit";
    form.append(save, publish);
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
    form.prepend(select, load);
  } catch (error) {
    status.textContent = error.message;
  }
})();
