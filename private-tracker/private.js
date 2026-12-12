"use strict";

window.PrivateTracker = (() => {
  const { open, deviceMatches, matchURL, uuid } = window.TrackerSession;
  const el = id => document.getElementById(id);
  const sessionKey = "tvvc.tracker.active-coach";
  let coach;
  function signIn(id) {
    document.body.hidden = true;
    location.replace("/auth/start" + (id ? "?match=" + encodeURIComponent(id) : ""));
  }

  function showMessage(title, message, action, handle) {
    const section = el("private-home");
    const heading = document.createElement("h1");
    heading.textContent = title;
    const copy = document.createElement("p");
    copy.textContent = message;
    section.replaceChildren(heading, copy);
    if (action) {
      const button = document.createElement("button");
      button.className = "standard";
      button.textContent = action;
      button.onclick = handle;
      section.append(button);
    }
    section.hidden = false;
  }

  function history(matches) {
    const rows = new Map(matches.map(row => [row.id, row]));
    for (const pending of deviceMatches(coach)) rows.set(pending.id, pending);
    const section = el("private-home");
    section.innerHTML = `<div class="page-heading"><h1>Lineup Tracker</h1><div class="match-actions"><button class="standard" data-roster-editor>My roster</button><a class="primary" id="start-private">Start a match</a></div></div><ul id="lineup-history" class="private-history"></ul>`;
    el("start-private").href = matchURL(crypto.randomUUID()) + "&setup=1";
    const list = el("lineup-history");
    const items = [...rows.values()].sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));
    for (const row of items) {
      if (!uuid.test(row.id)) continue;
      const link = document.createElement("a");
      link.href = matchURL(row.id);
      const teams = document.createElement("strong");
      teams.textContent = `${row.home} vs ${row.away}`;
      const when = document.createElement("span");
      const date = new Date(row.updated);
      when.textContent = row.queued ? "Open to sync" : Number.isNaN(date.valueOf()) ? "Open match" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      link.append(teams, when);
      const li = document.createElement("li");
      const report = document.createElement("a");
      report.href = matchURL(row.id) + "&report=1";
      report.textContent = "Report";
      report.setAttribute("aria-label", "Match report for " + teams.textContent);
      li.append(link, report);
      list.append(li);
    }
    if (!list.childElementCount) {
      const empty = document.createElement("p");
      empty.textContent = "Your saved matches will appear here.";
      section.append(empty);
    }
    const sample = document.createElement("a");
    sample.href = matchURL(crypto.randomUUID()) + "&sample=1";
    sample.className = "text-button";
    sample.textContent = "Try sample lineup";
    section.append(sample);
    const planner = document.createElement("a");
    planner.href = "/?app=planner";
    planner.textContent = "Open Lineup Planner";
    planner.className = "standard";
    section.append(planner);
    section.hidden = false;
    document.title = "My matches • TVVC Lineup Tracker";
  }

  async function logout(button) {
    button.disabled = true;
    try {
      const result = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", signal: AbortSignal.timeout(10000) });
      if (!result.ok && result.status !== 401) throw Error();
      document.body.hidden = true;
      localStorage.removeItem(sessionKey);
      location.replace("/?signed-out=1");
    } catch {
      button.disabled = false;
      const feedback = el("sync-feedback");
      feedback.textContent = "Could not sign out. Reconnect and try again.";
      feedback.hidden = false;
    }
  }

  async function initialize() {
    const main = el("main");
    const home = document.createElement("section");
    home.id = "private-home";
    const feedback = document.createElement("div");
    feedback.id = "sync-feedback";
    feedback.setAttribute("role", "status");
    feedback.hidden = true;
    main.prepend(feedback, home);
    el("storage").hidden = true;
    const params = new URLSearchParams(location.search);
    const isMatch = location.pathname.replace(/\/$/, "") === "/match";
    const id = params.get("id");
    if (!isMatch && params.has("signed-out")) {
      showMessage("Signed out", "Sign in to open your matches.", "Sign in", () => signIn());
      return;
    }
    if (isMatch && !uuid.test(id || "")) {
      location.replace("/");
      return;
    }
    showMessage("Opening tracker…", "");
    try {
      const response = await fetch(isMatch ? "/api/matches/" + id : "/api/matches", {
        cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(15000),
      });
      if (response.status === 401) {
        if (!isMatch && params.get("app") === "planner") location.replace("/auth/start?app=planner");
        else signIn(isMatch ? id : null);
        return;
      }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (typeof data.coach !== "string" || !data.coach) throw Error();
      coach = data.coach;
      window.TeamRoster.connect(coach, data.roster);
      if (localStorage.getItem(sessionKey) !== coach) localStorage.setItem(sessionKey, coach);
      window.addEventListener("storage", event => {
        if ((event.key === sessionKey && event.newValue !== coach) || event.key === null) {
          document.body.hidden = true;
          location.replace(event.newValue ? "/" : "/?signed-out=1");
        }
      });
      const nav = document.createElement("div");
      nav.className = "account-nav";
      nav.innerHTML = `<a href="/">My matches</a><button type="button">Sign out</button>`;
      nav.querySelector("button").onclick = event => logout(event.currentTarget);
      el("storage").after(nav);
      document.querySelector(".brand").href = "/";
      if (!isMatch) {
        if (!Array.isArray(data.matches)) throw Error();
        const planning = params.get("app") === "planner";
        if (planning) {
          showMessage("Lineup Planner", data.rotationTeams?.length ? "Choose a team to build and test a lineup." : "Your coach account has no assigned planning teams.");
          document.title = "TVVC Lineup Planner";
        } else history(data.matches);
        for (const team of planning ? data.rotationTeams ?? [] : []) {
          const editor = document.createElement("a");
          editor.className = "standard";
          editor.href = "/rotation-editor.html?team=" + encodeURIComponent(team);
          editor.textContent = "Edit " + team.replaceAll("-", " ") + " rotation plans";
          home.append(editor);
        }
        // Recheck the signed-in identity before showing a backgrounded match list.
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) home.hidden = true;
          else location.reload();
        });
        return;
      }
      if (!Number.isSafeInteger(data.revision) || data.revision < 0 || !Object.hasOwn(data, "match")) throw Error();
      let session;
      try {
        window.FormationDefaults.connect(coach, data.defaults);
        session = open(id, data, signIn);
      } catch {
        showMessage("Match unavailable", "The saved match could not be opened on this device.", "My matches", () => location.assign("/"));
        return;
      }
      el("storage").hidden = false;
      home.hidden = true;
      return session;
    } catch {
      showMessage("Tracker unavailable", "Connect to the internet to open your private matches.", "Try again", () => location.reload());
    }
  }
  window.addEventListener("pagehide", () => { document.body.hidden = true; });
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  return { initialize };
})();
