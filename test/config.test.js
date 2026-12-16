import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateSources, allOptions, enabledOptions, backgroundsId, classId } from "../src/config.js";

const realConfig = JSON.parse(
  readFileSync(new URL("../public/data/sources.json", import.meta.url), "utf8"),
);

test("public/data/sources.json is valid", () => {
  assert.deepEqual(validateSources(realConfig), []);
});

const validClass = () => ({
  name: "guerrero",
  "hp-die": "8",
  summary: "s",
  description: "d",
  "relevant-stats": { fue: 10, des: 5, con: 8, int: 0, sab: 2, car: 0 },
  talents: [
    { values: [2], result: "a" },
    { values: [3, 4, 5, 6], result: "b" },
    { values: [7, 8, 9], result: "c" },
    { values: [10, 11], result: "d" },
    { values: [12], result: "e" },
  ],
});
const d20Table = (prefix = "T") => Object.fromEntries(Array.from({ length: 20 }, (_, i) => [String(i + 1), `${prefix}${i + 1}`]));

test("validation reports common mistakes", () => {
  assert.equal(validateSources({}).length, 1);

  const shortTable = d20Table();
  delete shortTable["20"];
  const errors = validateSources([
    { source: "A", backgrounds: { ...shortTable, 21: "Extra" } },
    { source: "A" },
    {
      source: "B",
      classes: [
        { ...validClass(), "hp-die": "ocho" },
        { ...validClass(), "relevant-stats": { fue: 1, des: 1, con: 1, int: 1, sab: 1, cha: 1 } },
        { ...validClass(), name: "ceros", "relevant-stats": { fue: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 } },
        { ...validClass(), name: "mago", talents: [{ values: [1, 2], result: "a" }, { values: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], result: "b" }] },
      ],
    },
  ]);
  const expectations = [
    /falta el trasfondo "20"/,
    /clave de trasfondo "21"/,
    /nombre de fuente repetido/,
    /"hp-die"/,
    /nombre de clase repetido/,
    /relevant-stats\.car/,
    /relevant-stats\.cha/,
    /al menos un valor mayor que 0/,
    /valor de talento 1 fuera de 2–12/,
    /valor de talento 2 aparece/,
    /ningún talento cubre 12/,
  ];
  for (const re of expectations) assert.ok(errors.some((e) => re.test(e)), `expected an error matching ${re}\n${errors.join("\n")}`);
});

test("sources without backgrounds or classes are allowed", () => {
  assert.deepEqual(validateSources([{ source: "Solo clases", classes: [validClass()] }, { source: "Vacía" }]), []);
});

test("enabledOptions drops disabled ids and keeps new content enabled", () => {
  const sources = [
    { source: "A", backgrounds: d20Table("A"), classes: [validClass()] },
    { source: "B", backgrounds: d20Table("B"), classes: [{ ...validClass(), name: "mago" }] },
  ];
  assert.equal(allOptions(sources).backgroundTables.length, 2);

  const { backgroundTables, classes } = enabledOptions(sources, [
    backgroundsId("A"),
    classId("A", "guerrero"),
    "id-that-no-longer-exists",
  ]);
  assert.deepEqual(backgroundTables.map((b) => b.source), ["B"]);
  assert.deepEqual(classes.map((c) => `${c.source}/${c.name}`), ["B/mago"]);
});
