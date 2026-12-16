// Ids and formatting shared by the popover and the background page.

export const ID = "com.shadowdark.character-generator";
export const HISTORY_KEY = `${ID}/history`; // room metadata key
export const DISABLED_KEY = `${ID}/disabled`; // room metadata: ids the GM turned off
export const CHANNEL = `${ID}/created`; // broadcast channel
export const MAX_HISTORY = 20; // room metadata is size-limited; keep it small
export const MAX_HISTORY_BYTES = 10_000; // and never let the history take more than ~10 KB

export function formatModifier(mod) {
  return mod > 0 ? `+${mod}` : String(mod);
}

/** One-line summary of a completed character, used for notifications. */
export function summarize(entry) {
  const c = entry.character;
  const stats = c.stats
    .map((s) => `${s.name} ${s.value} (${formatModifier(s.modifier)})`)
    .join(", ");
  const parts = [];
  if (c.class) parts.push(c.ancestry.name, c.class.name, `${c.hp.total} PG`);
  parts.push(stats);
  if (c.gold) parts.push(`${c.gold.value} po`);
  if (c.talent) parts.push(`Talento: ${c.talent.result.replaceAll("#", "")}`);
  if (c.background) parts.push(`Trasfondo: ${c.background.name}`);
  return `${entry.playerName} creó un personaje: ${parts.join(" · ")}`;
}

/** Minimal shape check for data coming from room metadata or broadcasts. */
export function isEntry(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof value.id === "string" &&
    typeof value.playerName === "string" &&
    Array.isArray(value.character?.stats)
  );
}
