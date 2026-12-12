"use strict";

// A separate dialog keeps the underlying setup form and its draft selections intact.
window.pickCourtPlayer = function ({ title, choices, select, manual = false, clear = false }) {
  const dialog = document.createElement("dialog");
  dialog.className = "court-picker";
  dialog.setAttribute("aria-label", title);
  const heading = document.createElement("h2");
  heading.textContent = title;
  const header = document.createElement("div");
  header.className = "picker-heading";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "picker-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close player list");
  close.onclick = () => dialog.close();
  header.append(heading, close);
  dialog.append(header);
  function action(label, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = handler;
    dialog.append(button);
  }
  function choose(player) {
    dialog.close();
    select(player);
  }
  for (const { player, label } of choices) action(label, () => choose(player));
  if (manual) {
    const form = document.createElement("form");
    form.innerHTML = '<label>Player name<input name="player" maxlength="48" required></label><label>Jersey (optional)<input name="jersey" maxlength="2" pattern="[0-9]{1,2}" inputmode="numeric"></label><button>Add player</button>';
    form.onsubmit = event => {
      event.preventDefault();
      const name = form.elements.player.value.trim();
      if (name) choose({ name, number: form.elements.jersey.value });
    };
    dialog.append(form);
  }
  if (!choices.length && !manual) {
    const empty = document.createElement("p");
    empty.textContent = "No available players.";
    dialog.append(empty);
  }
  if (clear) action("Clear assignment", () => choose(null));
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
};
