"use strict";

// The server-supplied coach identity fences each device's unacknowledged writes.
window.TrackerSession = (() => {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const prefix = coach => "tvvc.lineup." + encodeURIComponent(coach) + ".";
  const matchURL = id => "/match?id=" + encodeURIComponent(id);

  function deviceMatches(coach) {
    const mine = prefix(coach);
    const rows = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(mine)) continue;
      const id = key.slice(mine.length);
      if (!uuid.test(id)) continue;
      try {
        const local = JSON.parse(localStorage.getItem(key));
        if (local?.dirty && local.match) {
          rows.push({ id, home: local.match.home, away: local.match.away, updated: local.updated, queued: true });
        }
      } catch {
        // An unreadable record should not hide this coach's other matches.
      }
    }
    return rows;
  }

  function open(id, data, signIn) {
    const { coach, revision, match: remote } = data;
    const key = prefix(coach) + id;
    const badge = document.getElementById("storage");
    const feedback = document.getElementById("sync-feedback");
    let lastRaw = localStorage.getItem(key);
    const local = lastRaw ? JSON.parse(lastRaw) : null;
    let saved = local?.dirty ? local : { match: remote, revision, pending: null, dirty: false };
    if (saved.match) {
      if (saved.match.version !== 1) throw Error("This match uses an unsupported format.");
      window.Courtline.view(saved.match);
    }
    let timer, busy = false, blocked = false;

    function message(short, detail = "", action, onClick) {
      badge.textContent = short;
      feedback.hidden = !detail;
      feedback.replaceChildren(detail);
      if (action) {
        const button = document.createElement("button");
        button.className = "standard";
        button.textContent = action;
        button.addEventListener("click", onClick);
        feedback.append(" ", button);
      }
    }
    function staleTab() {
      blocked = true;
      message("Reload match", "Another tab changed this match.", "Reload", () => location.reload());
    }
    function checkpoint(next) {
      if (localStorage.getItem(key) !== lastRaw) {
        staleTab();
        throw Error("Another tab changed this match. Reload before scoring.");
      }
      // Keep a revision marker for other tabs after sync; only queued work needs a roster on disk.
      const raw = JSON.stringify(next.dirty ? next : { revision: next.revision, dirty: false });
      localStorage.setItem(key, raw);
      lastRaw = raw;
      saved = next;
    }
    function schedule(delay = 200) {
      clearTimeout(timer);
      if (!navigator.onLine) {
        message("Saved on device", "Offline. Changes will sync when you reconnect.");
      } else {
        message("Saving…");
        timer = setTimeout(sync, delay);
      }
    }
    function persist(match) {
      if (blocked) throw Error("Resolve the save notice above the court before scoring.");
      checkpoint({ ...saved, match, updated: new Date().toISOString(), dirty: true });
      schedule();
    }
    function separate(match, releaseConflict = false) {
      if (releaseConflict && localStorage.getItem(key) !== lastRaw) {
        staleTab();
        return;
      }
      const newId = crypto.randomUUID();
      const copy = { match, revision: 0, dirty: true, pending: null, updated: new Date().toISOString() };
      localStorage.setItem(prefix(coach) + newId, JSON.stringify(copy));
      if (releaseConflict) localStorage.removeItem(key);
      location.assign(matchURL(newId));
    }
    async function sync() {
      if (busy || blocked || !saved.dirty) return;
      busy = true;
      try {
        // Replay the exact pending write if its response was lost mid-rally.
        if (!saved.pending) checkpoint({ ...saved, pending: { revision: saved.revision, match: saved.match } });
        const pending = saved.pending;
        const response = await fetch("/api/matches", {
          method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, coach, ...pending }), signal: AbortSignal.timeout(15000),
        });
        if (response.status === 409) {
          blocked = true;
          message("Two versions", "Another device saved this match. Keep your scoring as a separate match to preserve both versions.",
            "Save a separate match", () => {
              try { separate(saved.match, true); }
              catch { message("Saved on device", "The copy could not be saved. Make space on this device and reload to retry."); }
            });
          return;
        }
        if (response.status === 401 || response.status === 403) {
          blocked = true;
          signIn(id);
          return;
        }
        if (!response.ok && response.status < 500 && response.status !== 429) {
          blocked = true;
          message("Saved on device", "The server could not accept this match. Your scoring is saved on this device.");
          return;
        }
        if (!response.ok) throw Error("Unavailable");
        const ack = await response.json();
        if (!Number.isSafeInteger(ack.revision) || ack.revision < 1) throw Error("Invalid revision");
        const dirty = JSON.stringify(saved.match) !== JSON.stringify(pending.match);
        checkpoint({ ...saved, revision: ack.revision, pending: null, dirty });
        if (dirty) schedule(0);
        else message("Saved to tracker");
      } catch {
        if (!blocked) {
          message("Saved on device", "Waiting to sync your changes.", "Retry", sync);
          clearTimeout(timer);
          timer = setTimeout(sync, 10000);
        }
      } finally {
        busy = false;
      }
    }
    window.addEventListener("online", () => { if (saved.dirty && !blocked) schedule(0); });
    window.addEventListener("storage", event => {
      if ((event.key === key && event.newValue !== lastRaw) || event.key === null) staleTab();
    });
    if (saved.dirty) schedule();
    else message(remote ? "Saved to tracker" : "New match");
    return { match: saved.match, persist, separate };
  }
  return { open, deviceMatches, matchURL, uuid };
})();
