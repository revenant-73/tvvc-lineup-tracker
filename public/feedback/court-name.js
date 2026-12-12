"use strict";

window.courtPlayerName = function (name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || /^Jersey \d+$/i.test(name)) return name;
  const initial = Array.from(parts.at(-1))[0];
  return parts[0] + " " + initial.toLocaleUpperCase() + ".";
};
