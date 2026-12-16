import { test } from "node:test";
import assert from "node:assert/strict";
import { parseInline, parseBlocks } from "../src/markdown.js";

test("parseInline splits **bold** segments", () => {
  assert.deepEqual(parseInline("**Armas:** Todas las armas"), [
    { text: "Armas:", bold: true },
    { text: " Todas las armas", bold: false },
  ]);
  assert.deepEqual(parseInline("sin formato"), [{ text: "sin formato", bold: false }]);
  assert.deepEqual(parseInline("a **b** c **d**"), [
    { text: "a ", bold: false }, { text: "b", bold: true },
    { text: " c ", bold: false }, { text: "d", bold: true },
  ]);
  // Unclosed markers stay as text
  assert.deepEqual(parseInline("**abierto"), [{ text: "**abierto", bold: false }]);
});

test("parseBlocks: blank line = paragraph, single newline = line break", () => {
  assert.deepEqual(parseBlocks("a\nb\n\nc"), [["a", "b"], ["c"]]);
  assert.deepEqual(parseBlocks("\n\nsolo\n\n"), [["solo"]]);
});
