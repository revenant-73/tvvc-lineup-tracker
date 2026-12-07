"use strict";

window.FormationDefaults = (() => {
  const key = "courtline.formation-defaults.v1";
  let coach, account;
  function current() {
    if (coach) return account;
    return JSON.parse(localStorage.getItem(key) || '{"revision":0,"formations":{}}');
  }
  async function save(formations, revision) {
    if (coach) {
      const response = await fetch("/api/formation-defaults", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coach, formations, revision }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Could not save formation defaults.");
      account = { formations, revision: data.revision };
    } else {
      if (current().revision !== revision) throw Error("Defaults changed in another tab. Reopen this dialog to try again.");
      localStorage.setItem(key, JSON.stringify({ formations, revision: revision + 1 }));
    }
  }
  return {
    connect(identity, defaults) { coach = identity; account = defaults; },
    current, save,
    async forNewMatch(refresh) {
      if (!coach) {
        try { return current().formations; } catch { return {}; }
      }
      if (refresh && navigator.onLine) {
        const response = await fetch("/api/formation-defaults", { cache: "no-store", signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw Error("Could not load formation defaults. Try again.");
        const data = await response.json();
        if (data.coach !== coach) throw Error("Reopen the tracker with the original coach account.");
        account = { revision: data.revision, formations: data.formations };
      }
      return current().formations;
    },
  };
})();
