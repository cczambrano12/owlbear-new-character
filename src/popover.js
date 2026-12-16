import OBR from "@owlbear-rodeo/sdk";
import { generateCharacter, chooseClass } from "./generator.js";
import { HISTORY_KEY, DISABLED_KEY, CHANNEL, MAX_HISTORY, MAX_HISTORY_BYTES, formatModifier, isEntry } from "./shared.js";
import { loadSources, enabledOptions } from "./config.js";
import { buildSettings } from "./settings.js";
import { renderText } from "./markdown.js";
import "./style.css";

const createButton = document.querySelector("#create");
const historyList = document.querySelector("#history");
const emptyMessage = document.querySelector("#empty");
const settingsPanel = document.querySelector("#settings");
const settingsBody = document.querySelector("#settings-body");
const clearButton = document.querySelector("#clear-history");

let myEntryId = null; // highlight the character this player just created
let sources = null; // contents of sources.json (null if it failed to load)
let disabledIds = []; // what the GM turned off (room metadata)
const selectedOption = new Map(); // entry id -> chosen option index, kept across re-renders
const descriptionOpen = new Map(); // entry id -> whether its class description is expanded

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function line(label, value, detail) {
  const node = el("span", null, `${label}: `);
  node.append(el("strong", null, value));
  if (detail) node.append(` (${detail})`);
  return node;
}

function findClass(source, name) {
  const cls = sources?.find((s) => s.source === source)?.classes?.find((c) => c.name === name);
  return cls ? { source, name, data: cls } : null;
}

/** Talent text without the "#" stat markers used in sources.json (e.g. "#FUE"). */
const talentText = (text) => text.replaceAll("#", "");

function renderEntry(entry) {
  const c = entry.character;
  const card = el("li", entry.id === myEntryId ? "card mine" : "card");

  const header = el("div", "card-header");
  header.append(
    el("span", "player", entry.playerName),
    el("time", "time", new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
  );

  const stats = el("div", "stats");
  for (const s of c.stats) {
    const stat = el("div", "stat");
    stat.title = `3d6: ${s.dice.join(" + ")}`;
    stat.append(
      el("span", "stat-name", s.name),
      el("span", "stat-value", String(s.value)),
      el("span", "stat-mod", formatModifier(s.modifier)),
    );
    stats.append(stat);
  }

  const details = el("div", "details");
  if (c.class) {
    const cls = line("Clase", c.class.name);
    cls.querySelector("strong").className = "class-name";
    details.append(
      cls,
      line("Ascendencia", c.ancestry.name, `d12: ${c.ancestry.roll}`),
      line("PG", String(c.hp.total), `d${c.hp.die}: ${c.hp.roll} ${formatModifier(c.hp.conModifier)} CON${c.hp.roll + c.hp.conModifier < 1 ? ", mínimo 1" : ""}`),
      line("Talento", talentText(c.talent.result), `2d6: ${c.talent.dice.join(" + ")} = ${c.talent.total}`),
    );
    if (c.background) {
      details.append(line("Trasfondo", c.background.name, `d20: ${c.background.roll}, ${c.background.source}`));
    } else {
      details.append(el("span", "note", "Sin trasfondo: no hay tablas de trasfondos activas."));
    }
    details.append(line("Oro", `${c.gold.value} po`, `2d6: ${c.gold.dice.join(" + ")} × 5`));
  }

  card.append(header, stats, details);
  if (c.class) {
    const description = findClass(c.class.source, c.class.name)?.data.description;
    if (description) {
      const section = el("details", "class-description");
      // Open on the card of the player who just chose; collapsed for everyone else
      section.open = descriptionOpen.get(entry.id) ?? (entry.playerId === OBR.player.id && entry.id === myEntryId);
      section.addEventListener("toggle", () => descriptionOpen.set(entry.id, section.open));
      section.append(el("summary", null, "Descripción de la clase"), renderText(description));
      card.append(section);
    }
  }
  if (c.statAttempts > 1) {
    card.append(el("div", "note", `Atributos tirados ${c.statAttempts} veces (ninguno llegaba a 14).`));
  }
  if (!c.class) card.append(renderClassChoice(entry));
  return card;
}

/** Pending entries: the owner picks a class; everyone else sees the options read-only. */
function renderClassChoice(entry) {
  const options = entry.character.classOptions ?? [];
  if (entry.playerId !== OBR.player.id) return renderClassPreview(options);
  if (!options.length) {
    return el("div", "note", "No hay clases activas. Pide al GM que active alguna.");
  }

  const form = el("form", "class-choice");
  form.append(el("div", "class-choice-title", "Elige tu clase"));
  const groupName = `class-${entry.id}`;
  options.forEach((option, i) => {
    const label = el("label", "class-option");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = groupName;
    radio.value = String(i);
    radio.checked = selectedOption.get(entry.id) === i;
    radio.addEventListener("change", () => {
      selectedOption.set(entry.id, i);
      confirm.disabled = false;
    });

    const text = el("span", "class-option-text");
    const title = el("span", "class-option-title");
    title.append(el("strong", "class-name", option.name), ` ${formatModifier(option.score)}`);
    if (i === 0) title.append(el("span", "badge", "Recomendada"));
    text.append(title, el("span", "class-option-summary", findClass(option.source, option.name)?.data.summary ?? ""));
    label.append(radio, text);
    form.append(label);
  });

  const confirm = el("button", "secondary", "Elegir clase");
  confirm.type = "submit";
  confirm.disabled = !selectedOption.has(entry.id);
  form.append(confirm);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    confirm.disabled = true;
    completeCharacter(entry.id, options[selectedOption.get(entry.id)]).finally(() => (confirm.disabled = false));
  });
  return form;
}

/** What the rest of the table sees while a player is choosing: the ranked options and scores. */
function renderClassPreview(options) {
  const box = el("div", "class-choice");
  box.append(el("div", "class-choice-title waiting", "Eligiendo clase…"));
  if (!options.length) {
    box.append(el("div", "note", "No hay clases activas."));
    return box;
  }
  const list = el("ol", "class-preview");
  options.forEach((option, i) => {
    const item = el("li", "class-preview-item");
    item.title = findClass(option.source, option.name)?.data.summary ?? "";
    item.append(el("span", "class-name", option.name), el("span", "class-preview-score", formatModifier(option.score)));
    if (i === 0) item.append(el("span", "badge", "Recomendada"));
    list.append(item);
  });
  box.append(list);
  return box;
}

function renderHistory(metadata) {
  const history = Array.isArray(metadata[HISTORY_KEY]) ? metadata[HISTORY_KEY].filter(isEntry) : [];
  historyList.replaceChildren(...history.map(renderEntry));
  emptyMessage.hidden = history.length > 0;
}

function applyTheme(theme) {
  const root = document.documentElement.style;
  root.setProperty("--text", theme.text.primary);
  root.setProperty("--text-secondary", theme.text.secondary);
  root.setProperty("--paper", theme.background.paper);
  root.setProperty("--primary", theme.primary.main);
  root.setProperty("--primary-contrast", theme.primary.contrastText);
  document.documentElement.dataset.mode = theme.mode.toLowerCase();
}

/** Read-modify-write of the room history. `change` receives and returns the list. */
async function updateHistory(change) {
  const metadata = await OBR.room.getMetadata();
  const previous = Array.isArray(metadata[HISTORY_KEY]) ? metadata[HISTORY_KEY] : [];
  const history = change(previous).slice(0, MAX_HISTORY);
  // Room metadata has a size limit: drop the oldest entries if the history gets too big
  while (history.length > 1 && JSON.stringify(history).length > MAX_HISTORY_BYTES) history.pop();
  await OBR.room.setMetadata({ [HISTORY_KEY]: history });
}

/** Part 1: "Crear" — stats and class options. Shared with the table at once. */
async function createCharacter() {
  createButton.disabled = true;
  try {
    const { classes } = sources ? enabledOptions(sources, disabledIds) : { classes: [] };
    const entry = {
      id: crypto.randomUUID(),
      playerId: OBR.player.id,
      playerName: await OBR.player.getName(),
      createdAt: Date.now(),
      character: generateCharacter(undefined, { classes }),
    };
    myEntryId = entry.id;
    await updateHistory((history) => [entry, ...history]);
  } catch (error) {
    console.error(error);
    OBR.notification.show("No se pudo crear el personaje.", "ERROR");
  } finally {
    createButton.disabled = false;
  }
}

/** Part 2: the player chose a class — roll ancestry, PG, talent, background and gold, then tell everyone. */
async function completeCharacter(entryId, option) {
  try {
    const chosen = findClass(option.source, option.name);
    if (!chosen) throw new Error(`La clase "${option.name}" ya no está en sources.json`);
    const { backgroundTables } = enabledOptions(sources, disabledIds);

    let completed = null;
    await updateHistory((history) =>
      history.map((entry) => {
        if (entry.id !== entryId || entry.character.class) return entry;
        completed = { ...entry, character: chooseClass(entry.character, chosen, backgroundTables) };
        return completed;
      }),
    );
    if (!completed) throw new Error("El personaje ya no está en el historial o ya tiene clase");
    selectedOption.delete(entryId);

    // Notify everyone else right away (handled in background.js)
    await OBR.broadcast.sendMessage(CHANNEL, completed, { destination: "REMOTE" });
  } catch (error) {
    console.error(error);
    OBR.notification.show(`No se pudo completar el personaje: ${error.message}`, "ERROR");
  }
}

/** GM only. First click arms the button, a second click within 4 s clears the history. */
let clearTimer = null;
async function clearHistory() {
  if (!clearTimer) {
    clearButton.textContent = "¿Seguro? Pulsa otra vez";
    clearButton.classList.add("danger");
    clearTimer = setTimeout(resetClearButton, 4000);
    return;
  }
  resetClearButton();
  try {
    await OBR.room.setMetadata({ [HISTORY_KEY]: [] });
    selectedOption.clear();
  } catch (error) {
    console.error(error);
    OBR.notification.show("No se pudo borrar el historial.", "ERROR");
  }
}
function resetClearButton() {
  clearTimeout(clearTimer);
  clearTimer = null;
  clearButton.textContent = "Borrar historial";
  clearButton.classList.remove("danger");
}

OBR.onReady(async () => {
  applyTheme(await OBR.theme.getTheme());
  OBR.theme.onChange(applyTheme);

  // Settings panel is only visible to the GM (and follows role changes)
  const showSettingsFor = (role) => {
    settingsPanel.hidden = role !== "GM";
    clearButton.hidden = role !== "GM";
  };
  clearButton.addEventListener("click", clearHistory);
  showSettingsFor(await OBR.player.getRole());
  OBR.player.onChange((player) => showSettingsFor(player.role));

  let syncSettings = () => {};
  try {
    sources = await loadSources();
    syncSettings = buildSettings(settingsBody, sources);
  } catch (error) {
    console.error(error);
    const message = document.createElement("pre");
    message.className = "error";
    message.textContent = error.message;
    settingsBody.replaceChildren(message);
  }

  const onMetadata = (metadata) => {
    disabledIds = Array.isArray(metadata[DISABLED_KEY]) ? metadata[DISABLED_KEY] : [];
    renderHistory(metadata);
    syncSettings(disabledIds);
  };
  onMetadata(await OBR.room.getMetadata());
  OBR.room.onMetadataChange(onMetadata);

  createButton.addEventListener("click", createCharacter);
  createButton.disabled = false;
});
