"use strict";

(async () => {
  const endpoint = "/api/rotation-plans/15-black";
  const form = document.getElementById("editor");
  const status = document.getElementById("editor-status");
  const roles = ["Setter 1", "Outside 1", "Middle 1", "Right Side 1", "Outside 2", "Middle 2", "Setter 2", "Libero", "DS", "Extra outside"];
  const fields = [];
  let revision;
  let settings;
  const request = async (path, options) => {
    const response = await fetch(path, { cache: "no-store", ...options });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Could not load the lineup.");
    return data;
  };
  function current() {
    const names = fields.map(field => field.value.trim());
    return {
      starters: names.slice(0, 6),
      setterSub: names[6], libero: names[7], ds: names[8], outside: names[9], dsFor: settings.value,
    };
  }
  const preview = { names: {}, dsFor: "outside1" };
  function update() {
    preview.names = Object.fromEntries(roles.map((role, index) => [role, fields[index].value.trim() || role]));
    preview.dsFor = settings.value;
    window.refreshRotationPreview?.();
    document.getElementById("extra").textContent = "Set 2 option. " + preview.names["Extra outside"] + " can replace either starting outside.";
  }
  try {
    const state = await request(endpoint);
    revision = state.revision;
    form.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px";
    const initial = [...state.plan.starters, state.plan.setterSub, state.plan.libero, state.plan.ds, state.plan.outside];
    roles.forEach((role, index) => {
      const label = document.createElement("label");
      label.textContent = index < 6 ? "Zone " + (index + 1) + " · " + role : role;
      const input = document.createElement("input");
      input.style.width = "100%";
      input.required = true;
      input.maxLength = 36;
      input.value = initial[index];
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
    settings.value = state.plan.dsFor;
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
      try {
        const result = await request(endpoint, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision, plan: current(), publish: publishing }),
        });
        revision = result.revision;
        status.textContent = publishing ? "Role-only player view published." : "Private plan saved.";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        save.disabled = publish.disabled = false;
      }
    };
    window.rotationPreview = preview;
    update();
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
        match.sets.at(-1).players.forEach((player, index) => { fields[index].value = player.name.slice(0, 36); });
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
