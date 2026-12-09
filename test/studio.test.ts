/**
 * Unit tests for the pure parts of src/notebooklm/studio.ts: type codes,
 * format resolution, output selection, file naming and the markdown
 * renderers for flashcards, quiz and mind map data (shapes taken from live
 * NotebookLM artifacts, 2026-12).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  normalizeArtifactId,
  renderFlashcardsMarkdown,
  renderMindMapMarkdown,
  renderQuizMarkdown,
  resolveFormatIndex,
  selectStudioOutput,
  studioContentKind,
  studioTypeFromCode,
  uniquePath,
  validateDestinationDir,
  type StudioOutput,
} from "../src/notebooklm/studio.js";

const ID_A = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const ID_B = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";
const ID_C = "cccccccc-3333-4333-8333-cccccccccccc";

const outputs: StudioOutput[] = [
  { id: ID_C, type: "audio", typeCode: "1", title: "New one", details: "", status: "generating" },
  { id: ID_B, type: "infographic", typeCode: "7", title: "Chart", details: "", status: "ready" },
  { id: ID_A, type: "audio", typeCode: "1", title: "Old one", details: "", status: "ready" },
];

test("type codes map both ways and unknown codes are null", () => {
  assert.equal(studioTypeFromCode("1"), "audio");
  assert.equal(studioTypeFromCode("mindmap_app"), "mind_map");
  assert.equal(studioTypeFromCode("quiz"), "quiz");
  assert.equal(studioTypeFromCode("99"), null);
  assert.equal(studioTypeFromCode(null), null);
});

test("content kind: media is a file, the rest is text", () => {
  assert.equal(studioContentKind("video"), "file");
  assert.equal(studioContentKind("slides"), "file");
  assert.equal(studioContentKind("report"), "text");
  assert.equal(studioContentKind("mind_map"), "text");
});

test("formats resolve to dialog positions", () => {
  assert.equal(resolveFormatIndex("audio", "brief"), 1);
  assert.equal(resolveFormatIndex("audio", " Debate "), 3);
  assert.equal(resolveFormatIndex("video", "explainer"), 1);
  assert.equal(resolveFormatIndex("audio"), null);
  // Reports always need a template; briefing is the default.
  assert.equal(resolveFormatIndex("report"), 1);
  assert.equal(resolveFormatIndex("report", "custom"), 0);
  assert.throws(() => resolveFormatIndex("audio", "podcast"), /Valid formats: deep_dive/);
  assert.throws(() => resolveFormatIndex("quiz", "hard"), /no format choices/);
  assert.equal(resolveFormatIndex("quiz"), null);
  // Visual styles for infographics and comics.
  assert.equal(resolveFormatIndex("infographic", "professional"), 10);
  assert.equal(resolveFormatIndex("comic", "kawaii"), 2);
  assert.throws(() => resolveFormatIndex("comic", "anime"), /default, watercolor, kawaii, fantasy/);
  assert.equal(studioTypeFromCode("12"), "comic");
});

test("artifact ids are accepted bare or as URLs", () => {
  assert.equal(normalizeArtifactId(ID_A.toUpperCase()), ID_A);
  assert.equal(
    normalizeArtifactId(`https://notebook.google.com/notebook/abc/artifact/${ID_B}`),
    ID_B
  );
});

test("selection by id is exact and checks the type", () => {
  assert.equal(selectStudioOutput(outputs, { id: ID_B }).title, "Chart");
  assert.throws(() => selectStudioOutput(outputs, { id: ID_B, type: "audio" }), /is a infographic/);
  assert.throws(
    () => selectStudioOutput(outputs, { id: "00000000-0000-0000-0000-000000000000" }),
    /No Studio output with id/
  );
});

test("selection by type prefers a ready output over a newer generating one", () => {
  assert.equal(selectStudioOutput(outputs, { type: "audio" }).id, ID_A);
  const onlyGenerating = outputs.filter((o) => o.id !== ID_A);
  assert.equal(selectStudioOutput(onlyGenerating, { type: "audio" }).status, "generating");
  assert.throws(() => selectStudioOutput(outputs, { type: "quiz" }), /no quiz output yet/);
  assert.throws(() => selectStudioOutput(outputs, {}), /Pass `id` or `type`/);
});

test("uniquePath sanitises and never overwrites", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-test-"));
  try {
    const first = uniquePath(dir, 'a:b?"c".m4a');
    assert.equal(path.basename(first), "a_b__c_.m4a");
    fs.writeFileSync(first, "x");
    assert.equal(path.basename(uniquePath(dir, 'a:b?"c".m4a')), "a_b__c_ (1).m4a");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("destination dir must be absolute and is created", () => {
  assert.throws(() => validateDestinationDir("relative/dir"), /absolute path/);
  assert.throws(() => validateDestinationDir(undefined), /required/);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "studio-test-"));
  try {
    const nested = path.join(base, "x", "y");
    assert.equal(validateDestinationDir(nested), nested);
    assert.ok(fs.statSync(nested).isDirectory());
    const file = path.join(base, "file.txt");
    fs.writeFileSync(file, "x");
    assert.throws(() => validateDestinationDir(file), /not a directory/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("flashcards render as numbered front/back pairs", () => {
  const md = renderFlashcardsMarkdown({
    flashcards: [
      {
        f: { flashcardContentBlock: [{ type: "text", content: "Capital of Zarnovia?" }] },
        b: { flashcardContentBlock: [{ type: "text", content: "Velmora" }] },
      },
      {
        f: { flashcardContentBlock: [{ type: "text", content: "Ostrel flows into?" }] },
        b: { flashcardContentBlock: [{ type: "image" }] },
      },
    ],
    topics: { covered: [], followUp: [] },
  });
  assert.equal(
    md,
    "### 1. Capital of Zarnovia?\n\nVelmora\n\n### 2. Ostrel flows into?\n\n[image]\n"
  );
  assert.throws(() => renderFlashcardsMarkdown({ quiz: [] }), /flashcards data/);
});

test("quiz renders options, marks correct answers and keeps rationales and hints", () => {
  const md = renderQuizMarkdown({
    quiz: [
      {
        type: "multiple_choice",
        question: "Where does the Ostrel flow?",
        hint: "Think north.",
        answerOptions: [
          { text: "Lake Kemmar", isCorrect: true, rationale: "It flows north into it." },
          { text: "The sea", isCorrect: false, rationale: "No." },
        ],
      },
      {
        type: "multiple_select",
        question: "Pick the facts",
        answerOptions: [{ text: "A fact", isCorrect: true }],
      },
    ],
  });
  assert.equal(
    md,
    [
      "### 1. Where does the Ostrel flow?",
      "",
      "- A. Lake Kemmar ✅",
      "  - It flows north into it.",
      "- B. The sea",
      "  - No.",
      "",
      "Hint: Think north.",
      "",
      "### 2. Pick the facts",
      "",
      "_Select all that apply._",
      "",
      "- A. A fact ✅",
      "",
    ].join("\n")
  );
});

test("mind map renders as a nested list in document order", () => {
  const md = renderMindMapMarkdown({
    name: "Root",
    children: [
      { name: "River", children: [{ name: "Flows north" }, { name: "Lake Kemmar" }] },
      { name: "Zarnovia", children: [{ name: "Capital", children: [{ name: "Velmora" }] }] },
    ],
  });
  assert.equal(
    md,
    [
      "# Root",
      "",
      "- River",
      "  - Flows north",
      "  - Lake Kemmar",
      "- Zarnovia",
      "  - Capital",
      "    - Velmora",
      "",
    ].join("\n")
  );
  assert.throws(() => renderMindMapMarkdown({ children: [] }), /mind map data/);
});
