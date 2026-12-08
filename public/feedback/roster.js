"use strict";

window.TeamRoster = (() => {
  const el = id => document.getElementById(id);
  const localKey = "courtline.roster.v1";
  const empty = () => ({ revision: 0, players: [] });
  const privateBuild = document.querySelector('meta[name="tracker-deployment"]')?.content === "private";
  let coach;
  let accountRoster;

  function current() {
    if (privateBuild) return accountRoster;
    const raw = localStorage.getItem(localKey);
    return raw ? JSON.parse(raw) : empty();
  }

  async function save(players, revision) {
    if (privateBuild) {
      const response = await fetch("/api/roster", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coach, revision, players }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) accountRoster = data.roster;
        throw Error(data.error || "Could not save the roster. Try again.");
      }
      accountRoster = { ...accountRoster, revision: data.revision, players };
    } else {
      if (current().revision !== revision) throw Error("Your roster changed in another tab. Close and reopen the roster.");
      localStorage.setItem(localKey, JSON.stringify({ revision: revision + 1, players }));
    }
  }

  function addRow(player = {}) {
    const row = document.createElement("div");
    row.className = "roster-row";
    row.innerHTML = '<input aria-label="Jersey number" inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2"><input aria-label="Player name" maxlength="48"><button type="button" class="text-button">Remove</button>';
    const [number, name, remove] = row.children;
    number.value = player.number ?? "";
    name.value = player.name ?? "";
    remove.onclick = () => {
      const target = row.nextElementSibling?.firstElementChild || row.previousElementSibling?.firstElementChild || el("add-player");
      row.remove();
      target.focus();
    };
    el("roster-rows").append(row);
    return number;
  }

  const dialog = el("roster-dialog");
  const form = el("roster-form");
  let editRevision;
  function open() {
    el("roster-rows").replaceChildren();
    el("roster-error").textContent = "";
    dialog.showModal();
    editRevision = null;
    el("save-roster").disabled = true;
    try {
      const roster = current();
      if (!roster) throw Error("Reopen the tracker to load your roster.");
      editRevision = roster.revision;
      for (const player of roster.players) addRow(player);
      if (!roster.players.length) addRow();
      el("save-roster").disabled = false;
      el("roster-rows").querySelector("input")?.focus();
    } catch (error) {
      el("roster-error").textContent = error.message;
    }
  }
  document.addEventListener("click", event => {
    if (event.target.closest("[data-roster-editor]")) open();
  });
  el("add-player").onclick = () => addRow().focus();
  el("cancel-roster").onclick = () => dialog.close();
  dialog.addEventListener("cancel", event => {
    if (el("roster-fields").disabled) event.preventDefault();
  });
  form.onsubmit = async event => {
    event.preventDefault();
    if (editRevision === null || el("roster-fields").disabled) return;
    const players = [];
    const keys = new Set();
    try {
      for (const row of el("roster-rows").children) {
        const [jersey, playerName] = row.children;
        const number = jersey.value.trim();
        const name = playerName.value.trim();
        if (!number && !name) continue;
        if (!name) {
          playerName.focus();
          throw Error("Enter a player name.");
        }
        const key = window.Courtline.playerKey({ name, number });
        if (keys.has(key)) {
          jersey.focus();
          throw Error("This player or jersey number appears twice.");
        }
        keys.add(key);
        players.push({ number, name });
      }
      el("roster-fields").disabled = true;
      await save(players, editRevision);
      dialog.close();
      el("setup-form")?.dispatchEvent(new Event("roster-saved"));
      el("notice").textContent = "Team roster saved.";
    } catch (error) {
      el("roster-error").textContent = error instanceof TypeError ? "Could not reach the tracker. Reconnect and save again." : error.message;
    } finally {
      el("roster-fields").disabled = false;
    }
  };
  return {
    connect(identity, roster) { coach = identity; accountRoster = roster; },
    teams() { return current()?.teams ?? []; },
    players() {
      try { return current()?.players ?? []; } catch { return []; }
    },
  };
})();
