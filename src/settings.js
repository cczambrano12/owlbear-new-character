// GM-only panel to enable/disable backgrounds and classes per source.
// The DOM is built once; later metadata changes only update checkbox states,
// so open/closed sections are kept while other people change things.
import OBR from "@owlbear-rodeo/sdk";
import { allOptions } from "./config.js";
import { DISABLED_KEY } from "./shared.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Adds/removes ids from the room's disabled list (read-modify-write). */
async function setEnabled(ids, enabled, knownIds) {
  const metadata = await OBR.room.getMetadata();
  const disabled = new Set(Array.isArray(metadata[DISABLED_KEY]) ? metadata[DISABLED_KEY] : []);
  for (const id of ids) enabled ? disabled.delete(id) : disabled.add(id);
  // Drop ids for things no longer in sources.json, to keep room metadata small
  const pruned = [...disabled].filter((id) => knownIds.has(id));
  await OBR.room.setMetadata({ [DISABLED_KEY]: pruned });
}

/**
 * Builds the panel inside `container`. Returns `sync(disabledIds)` to refresh
 * checkbox states from room metadata.
 */
export function buildSettings(container, sources) {
  const { backgroundTables, classes } = allOptions(sources);
  const knownIds = new Set([...backgroundTables, ...classes].map((o) => o.id));
  const itemBoxes = new Map(); // id -> checkbox
  const groupBoxes = []; // { box, ids }
  const counter = el("p", "settings-count");

  function checkbox(label, ids, className) {
    const wrapper = el("label", className);
    const box = document.createElement("input");
    box.type = "checkbox";
    box.addEventListener("change", () => {
      setEnabled(ids, box.checked, knownIds).catch((error) => {
        console.error(error);
        OBR.notification.show("No se pudo guardar la configuración.", "ERROR");
      });
    });
    wrapper.append(box, el("span", null, label));
    return { wrapper, box };
  }

  function group(title, options, describe) {
    const section = el("details", "settings-group");
    const summary = el("summary");
    const ids = options.map((o) => o.id);
    const all = checkbox(`${title} (${options.length})`, ids, "group-toggle");
    // Clicking the checkbox shouldn't also open/close the <details>
    all.wrapper.addEventListener("click", (e) => e.stopPropagation());
    groupBoxes.push({ box: all.box, ids });
    summary.append(all.wrapper);

    const list = el("div", "settings-items");
    for (const option of options) {
      const item = checkbox(describe(option), [option.id], "settings-item");
      itemBoxes.set(option.id, item.box);
      list.append(item.wrapper);
    }
    section.append(summary, list);
    return section;
  }

  const nodes = sources.map((src) => {
    const section = el("section", "settings-source");
    section.append(el("h3", null, src.source));
    // Backgrounds: the whole d20 table is on or off
    const table = backgroundTables.find((b) => b.source === src.source);
    if (table) {
      const toggle = checkbox("Trasfondos (tabla d20)", [table.id], "group-toggle settings-row");
      toggle.wrapper.title = Object.entries(table.table).map(([roll, name]) => `${roll}. ${name}`).join("\n");
      itemBoxes.set(table.id, toggle.box);
      section.append(toggle.wrapper);
    }
    const srcClasses = classes.filter((c) => c.source === src.source);
    if (srcClasses.length) section.append(group("Clases", srcClasses, (c) => c.name));
    return section;
  });
  container.replaceChildren(counter, ...nodes);

  return function sync(disabledIds) {
    const disabled = new Set(Array.isArray(disabledIds) ? disabledIds : []);
    for (const [id, box] of itemBoxes) box.checked = !disabled.has(id);
    for (const { box, ids } of groupBoxes) {
      const on = ids.filter((id) => !disabled.has(id)).length;
      box.checked = on === ids.length;
      box.indeterminate = on > 0 && on < ids.length;
    }
    const activeTables = backgroundTables.filter((b) => !disabled.has(b.id)).length;
    const activeClasses = classes.filter((c) => !disabled.has(c.id)).length;
    counter.textContent = `Activas: ${activeTables}/${backgroundTables.length} tablas de trasfondos · ${activeClasses}/${classes.length} clases`;
  };
}
