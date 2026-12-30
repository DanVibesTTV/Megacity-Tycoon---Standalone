// Splits a choice's label into its name and its description, for the mobile version lying down: the
// button shows the name, a tap opens a window with the rest (openChoice in app.js).
//
//   'Sprawl Docks (90, you own 2/4)'              → { name: 'Sprawl Docks', detail: '90 cr, you own 2/4' }
//   'Swap: swap cash with a player you pick'      → { name: 'Swap', detail: 'Swap cash with a player you pick' }
//   'Roll the dice', '12: Clinic' (square number) → null: nothing to add, the button acts at once
export function splitChoice(label) {
  const m = /^(.+?) \(([^()]+)\)$/.exec(label) ?? /^(?!\d+:)([^:]+): (.+)$/.exec(label);
  if (!m) return null;
  // A leading number is always an amount of credits.
  const detail = m[2].replace(/^[+-]?\d[\d,]*(?=,|$)/, '$& cr');
  return { name: m[1], detail: detail[0].toUpperCase() + detail.slice(1) };
}
