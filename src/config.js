// Loading and validating public/data/sources.json, plus the enable/disable model.
import { STATS } from "./generator.js";

const STAT_KEYS = STATS.map((s) => s.toLowerCase()); // "fue", "des", ...
export const BACKGROUND_DIE = 20; // each source's background table is rolled on a d20
export const TALENT_MIN = 2; // talents are rolled on 2d6
export const TALENT_MAX = 12;

// Stable ids used to remember what the GM disabled (stored in room metadata).
// Backgrounds are enabled per source (whole table); classes one by one.
export const backgroundsId = (source) => `${source}::backgrounds`;
export const classId = (source, name) => `${source}::class::${name}`;

/** Fetches the config file. `no-cache` makes edits to the JSON show up on reload. */
export async function loadSources() {
  const base = import.meta.env?.BASE_URL ?? "/";
  const response = await fetch(`${base}data/sources.json`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`No se pudo cargar sources.json (HTTP ${response.status})`);
  const data = await response.json();
  const errors = validateSources(data);
  if (errors.length) throw new Error(`sources.json no es válido:\n- ${errors.join("\n- ")}`);
  return data;
}

/** Returns a list of human-readable problems; empty means the config is valid. */
export function validateSources(data) {
  const errors = [];
  const isText = (v) => typeof v === "string" && v.trim() !== "";

  if (!Array.isArray(data)) return ["El archivo debe ser una lista [ ... ] de fuentes."];

  const sourceNames = new Set();
  data.forEach((src, i) => {
    const where = isText(src?.source) ? `Fuente "${src.source}"` : `Fuente #${i + 1}`;
    if (!isText(src?.source)) errors.push(`${where}: falta "source".`);
    else if (sourceNames.has(src.source)) errors.push(`${where}: nombre de fuente repetido.`);
    else sourceNames.add(src.source);

    // backgrounds: optional; if present, a full d20 table { "1": "...", ..., "20": "..." }
    if (src.backgrounds !== undefined) {
      if (typeof src.backgrounds !== "object" || src.backgrounds === null || Array.isArray(src.backgrounds)) {
        errors.push(`${where}: "backgrounds" debe ser un objeto { "1": "Nombre", ... "20": "Nombre" }.`);
      } else {
        const expected = Array.from({ length: BACKGROUND_DIE }, (_, k) => String(k + 1));
        for (const key of expected) {
          if (!isText(src.backgrounds[key])) errors.push(`${where}: falta el trasfondo "${key}" (la tabla es de 1 a ${BACKGROUND_DIE}).`);
        }
        for (const key of Object.keys(src.backgrounds)) {
          if (!expected.includes(key)) errors.push(`${where}: clave de trasfondo "${key}" fuera de 1–${BACKGROUND_DIE}.`);
        }
      }
    }

    // classes: optional list
    if (src.classes !== undefined) {
      if (!Array.isArray(src.classes)) {
        errors.push(`${where}: "classes" debe ser una lista [ ... ].`);
      } else {
        const names = new Set();
        src.classes.forEach((cls, j) => validateClass(cls, j, where, names, errors));
      }
    }
  });
  return errors;
}

function validateClass(cls, j, where, names, errors) {
  const isText = (v) => typeof v === "string" && v.trim() !== "";
  const at = isText(cls?.name) ? `${where}, clase "${cls.name}"` : `${where}, clase #${j + 1}`;
  if (!isText(cls?.name)) errors.push(`${at}: falta "name".`);
  else if (names.has(cls.name)) errors.push(`${at}: nombre de clase repetido.`);
  else names.add(cls.name);

  const hpDie = Number(cls?.["hp-die"]);
  if (!Number.isInteger(hpDie) || hpDie < 1 || String(cls?.["hp-die"]).trim() === "") {
    errors.push(`${at}: "hp-die" debe ser un número (p. ej. "8").`);
  }
  if (!isText(cls?.summary)) errors.push(`${at}: falta "summary".`);
  if (!isText(cls?.description)) errors.push(`${at}: falta "description".`);

  const rs = cls?.["relevant-stats"];
  if (typeof rs !== "object" || rs === null) {
    errors.push(`${at}: falta "relevant-stats".`);
  } else {
    for (const key of STAT_KEYS) {
      if (typeof rs[key] !== "number" || rs[key] < 0) errors.push(`${at}: "relevant-stats.${key}" debe ser un número ≥ 0.`);
    }
    for (const key of Object.keys(rs)) {
      if (!STAT_KEYS.includes(key)) errors.push(`${at}: "relevant-stats.${key}" no es un atributo (${STAT_KEYS.join(", ")}).`);
    }
    if (STAT_KEYS.every((key) => !(rs[key] > 0))) errors.push(`${at}: "relevant-stats" necesita al menos un valor mayor que 0.`);
  }

  if (!Array.isArray(cls?.talents)) {
    errors.push(`${at}: "talents" debe ser una lista.`);
    return;
  }
  const seen = new Set();
  cls.talents.forEach((t, k) => {
    if (!isText(t?.result)) errors.push(`${at}: el talento #${k + 1} no tiene "result".`);
    if (!Array.isArray(t?.values) || t.values.length === 0) {
      errors.push(`${at}: el talento #${k + 1} necesita "values" (lista de números).`);
      return;
    }
    for (const v of t.values) {
      if (!Number.isInteger(v) || v < TALENT_MIN || v > TALENT_MAX) {
        errors.push(`${at}: valor de talento ${JSON.stringify(v)} fuera de ${TALENT_MIN}–${TALENT_MAX} (2d6).`);
      } else if (seen.has(v)) errors.push(`${at}: el valor de talento ${v} aparece en más de un talento.`);
      else seen.add(v);
    }
  });
  const missing = [];
  for (let v = TALENT_MIN; v <= TALENT_MAX; v++) if (!seen.has(v)) missing.push(v);
  if (missing.length) errors.push(`${at}: ningún talento cubre ${missing.join(", ")} (2d6 va de ${TALENT_MIN} a ${TALENT_MAX}).`);
}

/** Everything in the config, as flat lists with ids. */
export function allOptions(sources) {
  const backgroundTables = [];
  const classes = [];
  for (const src of sources) {
    if (src.backgrounds) {
      backgroundTables.push({ id: backgroundsId(src.source), source: src.source, table: src.backgrounds });
    }
    for (const cls of src.classes ?? []) {
      classes.push({ id: classId(src.source, cls.name), source: src.source, name: cls.name, data: cls });
    }
  }
  return { backgroundTables, classes };
}

/** Only the background tables and classes the GM has not disabled. */
export function enabledOptions(sources, disabledIds) {
  const disabled = new Set(Array.isArray(disabledIds) ? disabledIds : []);
  const { backgroundTables, classes } = allOptions(sources);
  return {
    backgroundTables: backgroundTables.filter((b) => !disabled.has(b.id)),
    classes: classes.filter((c) => !disabled.has(c.id)),
  };
}
