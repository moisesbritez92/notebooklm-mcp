/**
 * Unit tests for the pure parts of src/notebooklm/sources.ts: which row a
 * remove_source call targets, and upload-path validation.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  resolveSourceTarget,
  validateUploadPath,
  type SourceEntry,
} from "../src/notebooklm/sources.js";

const rows: SourceEntry[] = [
  { index: 1, title: "Example Domain", icon: "", selected: true },
  {
    index: 2,
    title: "MCP pasted text source. The fictional river Ostre…",
    icon: "description",
    selected: true,
  },
  { index: 3, title: "mcp-test-file.md", icon: "markdown", selected: true },
  { index: 4, title: "mcp-test-file-2.md", icon: "markdown", selected: false },
];

function target(input: Parameters<typeof resolveSourceTarget>[1]) {
  const r = resolveSourceTarget(rows, input);
  return "entry" in r ? r.entry.index : r.error;
}

test("exact title match wins over substring matches", () => {
  // "mcp-test-file.md" is also a substring candidate only of itself, but
  // "mcp-test-file" alone would be ambiguous — exact must not be.
  assert.equal(target({ title: "mcp-test-file.md" }), 3);
  assert.equal(target({ title: "MCP-TEST-FILE.MD" }), 3);
});

test("a unique substring selects the source", () => {
  assert.equal(target({ title: "example" }), 1);
  assert.equal(target({ title: "file-2" }), 4);
});

test("an ambiguous substring is refused and lists candidates", () => {
  const err = target({ title: "mcp-test-file" });
  assert.equal(typeof err, "string");
  assert.match(String(err), /matches 2 sources/);
  assert.match(String(err), /3\. mcp-test-file\.md/);
});

test("a full title matches a row the UI truncated with an ellipsis", () => {
  assert.equal(
    target({ title: "MCP pasted text source. The fictional river Ostrel flows north" }),
    2
  );
});

test("no match is refused and lists the sources", () => {
  assert.match(String(target({ title: "nonexistent" })), /No source matches/);
});

test("index selects by position; out of range is refused", () => {
  assert.equal(target({ index: 4 }), 4);
  assert.match(String(target({ index: 9 })), /No source at index 9/);
});

test("index and title must agree", () => {
  assert.equal(target({ index: 3, title: "mcp-test-file.md" }), 3);
  assert.match(String(target({ index: 1, title: "mcp-test-file.md" })), /Refusing to delete/);
});

test("neither title nor index is refused", () => {
  assert.match(String(target({})), /Pass `title` or `index`/);
});

test("validateUploadPath accepts a real absolute file and rejects the rest", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nlm-upload-"));
  try {
    const file = path.join(dir, "doc.md");
    fs.writeFileSync(file, "# hello\n");
    const empty = path.join(dir, "empty.txt");
    fs.writeFileSync(empty, "");

    assert.equal(validateUploadPath(file), null);
    assert.match(String(validateUploadPath("doc.md")), /must be absolute/);
    assert.match(String(validateUploadPath(path.join(dir, "missing.pdf"))), /not found/);
    assert.match(String(validateUploadPath(dir)), /Not a regular file/);
    assert.match(String(validateUploadPath(empty)), /empty/);
    assert.match(String(validateUploadPath("")), /must be the path/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
