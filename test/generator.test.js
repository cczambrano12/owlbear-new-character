import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STATS, cryptoDie, modifierFor, ancestryFor, rollStatSet, generateCharacter, rollBackground, rankClasses, talentFor, chooseClass,
} from "../src/generator.js";

/** Die that returns the given results in order (ignores `sides`). */
function scriptedDie(results) {
  let i = 0;
  return () => {
    if (i >= results.length) throw new Error("scripted die ran out of results");
    return results[i++];
  };
}

test("modifier table matches the spec", () => {
  const expected = {
    1: -4, 2: -4, 3: -4, 4: -3, 5: -3, 6: -2, 7: -2, 8: -1, 9: -1,
    10: 0, 11: 0, 12: 1, 13: 1, 14: 2, 15: 2, 16: 3, 17: 3, 18: 4, 19: 4,
  };
  for (const [value, mod] of Object.entries(expected)) {
    assert.equal(modifierFor(Number(value)), mod, `value ${value}`);
  }
});

test("ancestry table matches the spec", () => {
  const expected = [
    "Humano", "Humano", "Humano", "Humano", "Elfo", "Elfo",
    "Enano", "Enano", "Halfling", "Halfling", "Semi-orco", "Goblin",
  ];
  expected.forEach((name, i) => assert.equal(ancestryFor(i + 1), name, `d12 ${i + 1}`));
  assert.throws(() => ancestryFor(13));
});

test("stat set is rerolled until some value is 14+", () => {
  // First set: all 13s (4+4+5) → reroll. Second set: first stat 14 (6+4+4).
  const firstSet = Array(6).fill([4, 4, 5]).flat();
  const secondSet = [6, 4, 4, ...Array(5).fill([1, 1, 1]).flat()];
  const { rolls, attempts } = rollStatSet(scriptedDie([...firstSet, ...secondSet]));
  assert.equal(attempts, 2);
  assert.deepEqual(rolls.map((r) => r.total), [14, 3, 3, 3, 3, 3]);
});

test("generateCharacter assigns stats in order", () => {
  const statDice = [
    6, 6, 6, // FUE 18
    1, 1, 1, // DES 3
    3, 3, 4, // CON 10
    4, 4, 4, // INT 12
    5, 5, 5, // SAB 15
    2, 3, 2, // CAR 7
  ];
  const c = generateCharacter(scriptedDie(statDice));
  assert.deepEqual(c.stats.map((s) => s.name), STATS);
  assert.deepEqual(c.stats.map((s) => s.value), [18, 3, 10, 12, 15, 7]);
  assert.deepEqual(c.stats.map((s) => s.modifier), [4, -4, 0, 1, 2, -2]);
  assert.equal(c.statAttempts, 1);
  assert.equal(c.ancestry, undefined, "ancestry is rolled after choosing a class");
  assert.equal(c.gold, undefined, "gold is rolled after choosing a class");
});

test("random characters always satisfy the invariants", () => {
  for (let i = 0; i < 5000; i++) {
    const c = generateCharacter();
    assert.ok(c.stats.every((s) => s.value >= 3 && s.value <= 18));
    assert.ok(c.stats.some((s) => s.value >= 14));
  }
});

test("cryptoDie covers every face", () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) seen.add(cryptoDie(12));
  assert.deepEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("rollBackground picks an enabled table, then rolls d20 on it", () => {
  const table = (p) => Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), `${p}${i + 1}`]));
  const tables = [{ source: "A", table: table("A") }, { source: "B", table: table("B") }];
  assert.equal(rollBackground([], scriptedDie([])), null);
  // One table: only the d20 is rolled
  assert.deepEqual(rollBackground([tables[0]], scriptedDie([7])), { source: "A", roll: 7, name: "A7" });
  // Two tables: d2 picks the table (2 → "B"), then d20
  const sides = [];
  const die = (n) => (sides.push(n), n === 2 ? 2 : 20);
  assert.deepEqual(rollBackground(tables, die), { source: "B", roll: 20, name: "B20" });
  assert.deepEqual(sides, [2, 20]);
});

test("rankClasses: weighted average of modifiers, best first", () => {
  const stats = [
    { name: "FUE", modifier: 3 }, { name: "DES", modifier: 0 }, { name: "CON", modifier: 1 },
    { name: "INT", modifier: -2 }, { name: "SAB", modifier: 2 }, { name: "CAR", modifier: -1 },
  ];
  const cls = (name, rs) => ({ source: "S", name, data: { "relevant-stats": rs } });
  const ranked = rankClasses(stats, [
    cls("mago", { fue: 0, des: 2, con: 2, int: 10, sab: 0, car: 0 }),
    cls("guerrero", { fue: 10, des: 5, con: 8, int: 0, sab: 2, car: 0 }),
    cls("sacerdote", { fue: 2, des: 0, con: 3, int: 0, sab: 10, car: 2 }),
  ]);
  // guerrero: (30 + 0 + 8 + 4) / 25 = 1.68 → 1.7
  // sacerdote: (6 + 3 + 20 - 2) / 17 = 1.588 → 1.6
  // mago: (0 + 2 - 20) / 14 = -1.29 → -1.3
  assert.deepEqual(ranked.map((r) => [r.name, r.score]), [["guerrero", 1.7], ["sacerdote", 1.6], ["mago", -1.3]]);
});

const guerrero = {
  source: "Reglas Base",
  name: "guerrero",
  data: {
    "hp-die": "8",
    "relevant-stats": { fue: 10, des: 5, con: 8, int: 0, sab: 2, car: 0 },
    talents: [
      { values: [2], result: "Maestría" },
      { values: [3, 4, 5, 6], result: "+1 ATK" },
      { values: [7, 8, 9], result: "+2 a #FUE, #DES o #CON" },
      { values: [10, 11], result: "+1 CA" },
      { values: [12], result: "Cualquiera" },
    ],
  },
};
const d20 = (p) => Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), `${p}${i + 1}`]));

test("talentFor maps a 2d6 total to its talent", () => {
  const talents = guerrero.data.talents;
  assert.deepEqual([2, 3, 6, 7, 9, 10, 11, 12].map((t) => talentFor(talents, t)),
    ["Maestría", "+1 ATK", "+1 ATK", "+2 a #FUE, #DES o #CON", "+2 a #FUE, #DES o #CON", "+1 CA", "+1 CA", "Cualquiera"]);
  assert.throws(() => talentFor(talents, 13));
});

test("generateCharacter lists enabled classes ranked, without rolling class things", () => {
  const classes = ["a", "b", "c", "d", "e", "f", "g", "h"].map((name, i) => ({
    source: "S", name, data: { "relevant-stats": { fue: i, des: 1, con: 0, int: 0, sab: 0, car: 0 } },
  }));
  const c = generateCharacter(undefined, { classes });
  assert.equal(c.classOptions.length, 6, "only the top 6 classes are offered");
  const best = Math.max(...classes.map((cls) => rankClasses(c.stats, [cls])[0].score));
  assert.equal(c.classOptions[0].score, best);
  assert.ok(c.classOptions.every((o, i) => i === 0 || c.classOptions[i - 1].score >= o.score));
  assert.equal(c.class, undefined);
  assert.equal(c.background, undefined);
  assert.deepEqual(generateCharacter().classOptions, []);
});

test("chooseClass rolls ancestry, PG (die + CON), 2d6 talent, background, then gold", () => {
  const base = generateCharacter(scriptedDie([
    ...Array(6).fill([6, 6, 6]).flat(), // all 18s → CON +4
  ]));
  const sides = [];
  const results = [9, 5, 4, 5, 2, 13, 6, 5]; // d12=9, d8=5, 2d6=4+5, d2 picks table 2, d20=13, gold 2d6=6+5
  const die = (n) => (sides.push(n), results.shift());
  const tables = [{ source: "A", table: d20("A") }, { source: "B", table: d20("B") }];

  const c = chooseClass(base, guerrero, tables, die);
  assert.deepEqual(sides, [12, 8, 6, 6, 2, 20, 6, 6]);
  assert.deepEqual(c.ancestry, { roll: 9, name: "Halfling" });
  assert.deepEqual(c.class, { source: "Reglas Base", name: "guerrero" });
  assert.deepEqual(c.hp, { die: 8, roll: 5, conModifier: 4, total: 9 });
  assert.deepEqual(c.talent, { dice: [4, 5], total: 9, result: "+2 a #FUE, #DES o #CON" });
  assert.deepEqual(c.background, { source: "B", roll: 13, name: "B13" });
  assert.deepEqual(c.gold, { dice: [6, 5], value: 55 });
  assert.equal(base.class, undefined, "input is not modified");
});

test("chooseClass: PG is at least 1; no background when no table is enabled", () => {
  const base = generateCharacter(scriptedDie([
    6, 6, 6, 6, 6, 6, 1, 1, 1, 6, 6, 6, 6, 6, 6, 6, 6, 6, // CON 3 → -4
  ]));
  const c = chooseClass(base, guerrero, [], scriptedDie([1, 2, 1, 1, 1, 1])); // d12, d8, 2d6 talent, 2d6 gold
  assert.equal(c.hp.total, 1);
  assert.equal(c.talent.result, "Maestría");
  assert.equal(c.background, null);
});

test("random completed characters have gold between 10 and 60 in steps of 5", () => {
  for (let i = 0; i < 2000; i++) {
    const c = chooseClass(generateCharacter(), guerrero, []);
    assert.ok(c.gold.value >= 10 && c.gold.value <= 60 && c.gold.value % 5 === 0);
    assert.ok(c.ancestry.roll >= 1 && c.ancestry.roll <= 12);
  }
});
