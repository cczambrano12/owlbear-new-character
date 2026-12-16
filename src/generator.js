// Shadowdark character generation rules. Pure functions, no Owlbear dependency.

export const STATS = ["FUE", "DES", "CON", "INT", "SAB", "CAR"];

// [highest value in range, modifier]; anything above the last range is +4.
const MODIFIER_TABLE = [
  [3, -4],
  [5, -3],
  [7, -2],
  [9, -1],
  [11, 0],
  [13, +1],
  [15, +2],
  [17, +3],
];

// [highest d12 result in range, ancestry]
const ANCESTRY_TABLE = [
  [4, "Humano"],
  [6, "Elfo"],
  [8, "Enano"],
  [10, "Halfling"],
  [11, "Semi-orco"],
  [12, "Goblin"],
];

/** Fair die roll (1..sides) using crypto randomness, rejection-sampled to avoid modulo bias. */
export function cryptoDie(sides) {
  const limit = Math.floor(2 ** 32 / sides) * sides;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return (buf[0] % sides) + 1;
}

/** Rolls `count` dice of `sides`; returns the individual dice and their total. */
export function rollDice(count, sides, die = cryptoDie) {
  const dice = Array.from({ length: count }, () => die(sides));
  return { dice, total: dice.reduce((a, b) => a + b, 0) };
}

export function modifierFor(value) {
  for (const [max, mod] of MODIFIER_TABLE) if (value <= max) return mod;
  return +4;
}

export function ancestryFor(d12) {
  for (const [max, name] of ANCESTRY_TABLE) if (d12 <= max) return name;
  throw new RangeError(`d12 result out of range: ${d12}`);
}

/**
 * Step 1: roll 6 × 3d6, repeating the whole set until at least one value is 14+.
 * Returns the accepted set and how many sets were rolled in total.
 */
export function rollStatSet(die = cryptoDie) {
  let attempts = 0;
  let rolls;
  do {
    attempts++;
    rolls = STATS.map(() => rollDice(3, 6, die));
  } while (!rolls.some((r) => r.total >= 14));
  return { rolls, attempts };
}

/**
 * Background: pick one of the enabled source tables (equal chance), then roll d20 on it.
 * `tables` is [{ source, table: { "1": name, ..., "20": name } }]. Returns null if none enabled.
 */
export function rollBackground(tables, die = cryptoDie) {
  if (!tables.length) return null;
  const { source, table } = tables.length === 1 ? tables[0] : tables[die(tables.length) - 1];
  const roll = die(20);
  return { source, roll, name: table[String(roll)] };
}

/**
 * Class suggestions: for each class, the average of the character's stat modifiers
 * weighted by the class's "relevant-stats". Highest score first.
 * `classes` is [{ source, name, data: { "relevant-stats": { fue, des, ... } } }].
 */
export function rankClasses(stats, classes) {
  const modifiers = Object.fromEntries(stats.map((s) => [s.name.toLowerCase(), s.modifier]));
  return classes
    .map(({ source, name, data }) => {
      const weights = Object.entries(data["relevant-stats"]);
      const totalWeight = weights.reduce((sum, [, w]) => sum + w, 0);
      const weighted = weights.reduce((sum, [stat, w]) => sum + w * (modifiers[stat] ?? 0), 0);
      return { source, name, score: Math.round((weighted / totalWeight) * 10) / 10 };
    })
    .sort((a, b) => b.score - a.score);
}

/** Finds the talent whose "values" contain the 2d6 total. */
export function talentFor(talents, total) {
  const talent = talents.find((t) => t.values.includes(total));
  if (!talent) throw new RangeError(`Ningún talento cubre el resultado ${total}`);
  return talent.result;
}

/**
 * Part 1 (button "Crear"): stats and the ranked list of
 * enabled classes for the player to choose from.
 * `classOptions` keeps only name/source/score (summaries are looked up in the
 * config when shown) and only the top `maxClassOptions` (6) are offered to the player.
 */
export function generateCharacter(die = cryptoDie, { classes = [], maxClassOptions = 6 } = {}) {
  // Steps 1–3: stats in order, with modifiers
  const { rolls, attempts } = rollStatSet(die);
  const stats = rolls.map((r, i) => ({
    name: STATS[i],
    value: r.total,
    modifier: modifierFor(r.total),
    dice: r.dice,
  }));

  return {
    stats,
    statAttempts: attempts,
    // Step 4: classes ranked by how well they fit the stats
    classOptions: rankClasses(stats, classes).slice(0, maxClassOptions),
  };
}

/**
 * Part 2 (after the player picks a class): ancestry, hit points, talent, background and gold.
 * `chosen` is { source, name, data } for the class (data = the class from sources.json).
 * Returns a new character object; the input is not modified.
 */
export function chooseClass(character, chosen, backgroundTables, die = cryptoDie) {
  const hpDie = Number(chosen.data["hp-die"]);
  const conModifier = character.stats.find((s) => s.name === "CON").modifier;

  // Step 5: ancestry from a d12
  const ancestryRoll = die(12);

  // Step 6: hit points = hit die + CON modifier (minimum 1)
  const hpRoll = die(hpDie);
  const hp = { die: hpDie, roll: hpRoll, conModifier, total: Math.max(1, hpRoll + conModifier) };

  // Step 7: talent on 2d6
  const talentRoll = rollDice(2, 6, die);
  const talent = { dice: talentRoll.dice, total: talentRoll.total, result: talentFor(chosen.data.talents, talentRoll.total) };

  // Step 8: background — pick one of the enabled source tables at random, then d20
  const background = rollBackground(backgroundTables, die);

  // Step 9: 2d6 × 5 gold pieces
  const goldRoll = rollDice(2, 6, die);

  return {
    ...character,
    class: { source: chosen.source, name: chosen.name },
    ancestry: { roll: ancestryRoll, name: ancestryFor(ancestryRoll) },
    hp,
    talent,
    background,
    gold: { dice: goldRoll.dice, value: goldRoll.total * 5 },
  };
}
