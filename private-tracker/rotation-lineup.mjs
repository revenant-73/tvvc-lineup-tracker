const backRow = [0, 4, 5];

export function rotationSlots(plan) {
  const slots = [...plan.starters];
  return Array.from({ length: 6 }, (_, index) => {
    for (const { rotation, incoming, outgoing } of plan.substitutions) {
      if (rotation !== index + 1) continue;
      const slot = slots.indexOf(outgoing);
      if (slot < 0 || slots.includes(incoming)) throw Error(
        `Rotation ${rotation}: ${outgoing} must be on court and ${incoming} must be on the bench.`
      );
      slots[slot] = incoming;
    }
    return [...slots];
  });
}

export function plannedCourt(plan, slots, rotation, serving) {
  let liberoOnCourt = false;
  return slots[rotation].map((_, zone) => {
    const slot = (zone + rotation) % 6;
    const player = slots[rotation][slot];
    const libero = backRow.includes(zone) && plan.liberos.find(entry =>
      entry.player && entry.replaces.includes(player) && !(serving && zone === 0 && entry.servesFor !== player)
    );
    if (libero && !liberoOnCourt) {
      liberoOnCourt = true;
      return { player: libero.player, slot, libero: true };
    }
    return { player, slot, libero: false };
  });
}
