/**
 * The character as DiceCloud describes it (the IR), kept as text with the actor
 * when it's imported, so everyone who can open the actor sees the same sheet.
 */
const read = new WeakMap(); // actor -> { text, ir }

export function irOf(actor) {
  const text = actor.getFlag('foundcloud', 'ir');
  if (!text) return null;
  const known = read.get(actor);
  if (known?.text === text) return known.ir;
  let ir = null;
  try { ir = JSON.parse(text); } catch (error) { console.warn('FoundCloud | Could not read the stored character:', error); }
  read.set(actor, { text, ir });
  return ir;
}
