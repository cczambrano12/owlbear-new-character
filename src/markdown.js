// Tiny formatter for the text fields in sources.json.
// Supports **bold**, line breaks (\n) and paragraphs (blank line).
// Builds DOM nodes with textContent only, so the text can never inject HTML.

/** Splits a line into [{ text, bold }] segments on **…** markers. */
export function parseInline(line) {
  const segments = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (const match of line.matchAll(re)) {
    if (match.index > last) segments.push({ text: line.slice(last, match.index), bold: false });
    segments.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < line.length) segments.push({ text: line.slice(last), bold: false });
  return segments;
}

/** Splits text into paragraphs (blank-line separated), each a list of lines. */
export function parseBlocks(text) {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.split("\n").filter((l) => l.trim() !== ""))
    .filter((lines) => lines.length);
}

/** Returns a DocumentFragment with <p> elements for the given text. */
export function renderText(text) {
  const fragment = document.createDocumentFragment();
  for (const lines of parseBlocks(text)) {
    const p = document.createElement("p");
    lines.forEach((line, i) => {
      if (i > 0) p.append(document.createElement("br"));
      for (const { text: t, bold } of parseInline(line)) {
        if (bold) {
          const strong = document.createElement("strong");
          strong.textContent = t;
          p.append(strong);
        } else {
          p.append(t);
        }
      }
    });
    fragment.append(p);
  }
  return fragment;
}
