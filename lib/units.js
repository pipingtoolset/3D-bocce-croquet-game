// US customary units for everything the player reads. The games work in metres and metres per second internally.
export const FT_PER_M = 3.280839895;
export const MPH_PER_MS = 2.2369362921;

/** Metres as feet and inches, to the nearest inch: "12 ft 4 in", "7 in", "3 ft". */
export function ftIn(m) {
  const total = Math.round(Math.abs(m) * FT_PER_M * 12), ft = Math.floor(total / 12), inch = total % 12;
  if (ft === 0) return `${inch} in`;
  return inch ? `${ft} ft ${inch} in` : `${ft} ft`;
}
/** Metres as whole feet: "42 ft". */
export function feet(m) { return `${Math.round(Math.abs(m) * FT_PER_M)} ft`; }
/** Metres per second as miles per hour: "6.3 mph". */
export function mph(ms) { return `${(Math.abs(ms) * MPH_PER_MS).toFixed(1)} mph`; }
/** Feet to metres, for laying courts out in the units they are specified in. */
export const ft = n => n * 0.3048;
