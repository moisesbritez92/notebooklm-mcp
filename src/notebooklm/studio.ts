/**
 * NotebookLM Studio outputs: generate, list, fetch and delete.
 *
 * Verified 2026-12 against the "Gemini Notebook" layout (ES locale). Every
 * anchor is a test id, data attribute, component class or Material-Symbols
 * icon name, so the module does not depend on the UI language.
 *
 * How the Studio panel works:
 *   - Each output kind has a create tile carrying `data-artifact-type`.
 *     Clicking it opens a customisation dialog (format radios, a focus
 *     textarea, "Generate"); nothing is generated until "Generate" is clicked.
 *   - Generated outputs are listed as `[data-testid="artifact-item"]` rows
 *     with `data-artifact-type` and `data-generating`. The row's id is in
 *     `aria-labelledby="artifact-labels-<uuid>"`. The list re-sorts as
 *     outputs finish, so rows are always located by id, never by position.
 *   - Audio, video, infographic and slides are downloaded from the row's
 *     "more" menu. Report, flashcards, quiz and mind map have no download;
 *     their content is read from the artifact page
 *     (`/notebook/<nb>/artifact/<id>`): the report renders in the page, the
 *     other three in a sandboxed iframe whose `app-root[data-app-data]`
 *     attribute holds the full content as JSON.
 */

import fs from "fs";
import path from "path";
import type { Download, Page } from "patchright";
import { Selectors } from "./selectors.js";
import { safeSleep } from "../browser/watchdog.js";
import { log } from "../utils/logger.js";

export const STUDIO_OUTPUT_TYPES = [
  "audio",
  "video",
  "slides",
  "infographic",
  "comic",
  "mind_map",
  "report",
  "flashcards",
  "quiz",
] as const;
export type StudioOutputType = (typeof STUDIO_OUTPUT_TYPES)[number];

/** `data-artifact-type` value of each output kind (tiles and list rows). */
const TYPE_CODES: Record<StudioOutputType, string> = {
  audio: "1",
  report: "2",
  video: "3",
  infographic: "7",
  slides: "8",
  comic: "12",
  mind_map: "mindmap_app",
  flashcards: "flashcards",
  quiz: "quiz",
};

export function studioTypeFromCode(code: string | null | undefined): StudioOutputType | null {
  if (!code) return null;
  const hit = (Object.keys(TYPE_CODES) as StudioOutputType[]).find((t) => TYPE_CODES[t] === code);
  return hit ?? null;
}

/**
 * Format names per output kind, in the order the dialog shows them. For
 * `report` these are the template cards of the "Document" format; for
 * `infographic` and `comic` they are the visual styles.
 */
export const STUDIO_FORMATS: Partial<Record<StudioOutputType, readonly string[]>> = {
  audio: ["deep_dive", "brief", "critique", "debate"],
  video: ["short", "explainer"],
  slides: ["detailed", "presenter"],
  report: ["custom", "briefing", "study_guide", "blog_post"],
  infographic: [
    "auto",
    "kawaii",
    "clay",
    "sketch",
    "anime",
    "editorial",
    "instructional",
    "bento_grid",
    "bricks",
    "scientific",
    "professional",
  ],
  comic: ["default", "watercolor", "kawaii", "fantasy"],
};

const DEFAULT_REPORT_FORMAT = "briefing";

/**
 * Resolve a format name to its position in the dialog, or null for the
 * dialog's default. Throws on an unknown name.
 */
export function resolveFormatIndex(type: StudioOutputType, format?: string): number | null {
  const formats = STUDIO_FORMATS[type];
  const wanted = format ?? (type === "report" ? DEFAULT_REPORT_FORMAT : undefined);
  if (wanted === undefined) return null;
  if (!formats) {
    throw new Error(`Output type "${type}" has no format choices; omit \`format\`.`);
  }
  const index = formats.indexOf(wanted.trim().toLowerCase());
  if (index < 0) {
    throw new Error(
      `Unknown format "${wanted}" for ${type}. Valid formats: ${formats.join(", ")}.`
    );
  }
  return index;
}

/** How an output's content is retrieved. */
export function studioContentKind(type: StudioOutputType): "file" | "text" {
  return type === "audio" ||
    type === "video" ||
    type === "infographic" ||
    type === "slides" ||
    type === "comic"
    ? "file"
    : "text";
}

export interface StudioOutput {
  /** Artifact UUID; stable across reloads. */
  id: string;
  type: StudioOutputType | "unknown";
  /** Raw `data-artifact-type`, kept for kinds this module does not know yet. */
  typeCode: string;
  title: string;
  /** Subtitle as displayed, e.g. "3 fuentes · Hace 5 min" (locale-dependent). */
  details: string;
  status: "generating" | "ready";
}

// ---------------------------------------------------------------------------
// Panel helpers
// ---------------------------------------------------------------------------

/** `locator.isVisible()` does not wait; this does. */
async function becomesVisible(
  locator: ReturnType<Page["locator"]>,
  timeoutMs: number
): Promise<boolean> {
  return locator
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(() => true)
    .catch(() => false);
}

/**
 * Make sure the Studio panel is shown and its output list has rendered
 * (either rows or the empty-state message).
 */
async function ensureStudioPanel(page: Page): Promise<void> {
  const tile = page.locator(Selectors.studio.createTile).first();
  if (!(await becomesVisible(tile, 20_000))) {
    const expand = page.locator(Selectors.studio.expandPanelButton).first();
    if (await becomesVisible(expand, 1_000)) {
      await expand.click();
    }
    if (!(await becomesVisible(tile, 10_000))) {
      throw new Error(
        "Studio panel not found on the notebook page (it may be collapsed, or the layout changed)."
      );
    }
  }
  const listed = page
    .locator(`${Selectors.studio.artifactItem}, ${Selectors.studio.emptyList}`)
    .first();
  if (!(await becomesVisible(listed, 20_000))) {
    throw new Error("The Studio output list did not load.");
  }
}

async function readOutputsOnce(page: Page): Promise<StudioOutput[]> {
  const raw = await page.locator(Selectors.studio.artifactItem).evaluateAll(
    (items, sel) =>
      items.map((item) => ({
        labelledBy: item.querySelector(sel.idAnchor)?.getAttribute("aria-labelledby") ?? "",
        typeCode: item.getAttribute("data-artifact-type") ?? "",
        generating: item.getAttribute("data-generating") === "true",
        title: (item.querySelector(sel.title)?.textContent ?? "").replace(/\s+/g, " ").trim(),
        details: (item.querySelector(sel.details)?.textContent ?? "").replace(/\s+/g, " ").trim(),
      })),
    {
      idAnchor: Selectors.studio.artifactIdAnchor,
      title: Selectors.studio.artifactTitle,
      details: Selectors.studio.artifactDetails,
    }
  );
  return raw
    .map((r) => ({
      id: r.labelledBy.replace(/^artifact-labels-/, ""),
      type: studioTypeFromCode(r.typeCode) ?? ("unknown" as const),
      typeCode: r.typeCode,
      title: r.title,
      details: r.details,
      status: r.generating ? ("generating" as const) : ("ready" as const),
    }))
    .filter((o) => o.id.length > 0);
}

/**
 * List the notebook's Studio outputs. The list renders asynchronously after
 * the page loads, so it is read until two consecutive reads agree.
 */
export async function listStudioOutputs(page: Page): Promise<StudioOutput[]> {
  await ensureStudioPanel(page);
  let previous = "";
  let outputs: StudioOutput[] = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    outputs = await readOutputsOnce(page);
    const signature = outputs.map((o) => `${o.id}:${o.status}`).join("|");
    if (attempt > 0 && signature === previous) break;
    previous = signature;
    await safeSleep(page, 1_000);
  }
  return outputs;
}

/** Normalise an artifact id or artifact URL to the bare UUID. */
export function normalizeArtifactId(input: string): string {
  const trimmed = input.trim();
  return (trimmed.match(/artifact\/([a-f0-9-]{36})/i)?.[1] ?? trimmed).toLowerCase();
}

/**
 * Pick one output by id, or the first listed output of a type (the panel
 * lists the most recently finished first). Prefers a ready output when
 * selecting by type.
 */
export function selectStudioOutput(
  outputs: StudioOutput[],
  target: { id?: string; type?: StudioOutputType }
): StudioOutput {
  if (target.id) {
    const id = normalizeArtifactId(target.id);
    const hit = outputs.find((o) => o.id === id);
    if (!hit) {
      throw new Error(`No Studio output with id ${id}. Call list_studio_outputs to see the ids.`);
    }
    if (target.type && hit.type !== target.type) {
      throw new Error(`Output ${id} is a ${hit.type}, not a ${target.type}.`);
    }
    return hit;
  }
  if (!target.type) throw new Error("Pass `id` or `type`.");
  const ofType = outputs.filter((o) => o.type === target.type);
  const pick = ofType.find((o) => o.status === "ready") ?? ofType[0];
  if (!pick) {
    throw new Error(
      `This notebook has no ${target.type} output yet. Create one with generate_studio_output.`
    );
  }
  return pick;
}

function rowFor(page: Page, id: string) {
  return page
    .locator(Selectors.studio.artifactItem)
    .filter({ has: page.locator(`[aria-labelledby="artifact-labels-${id}"]`) });
}

async function openRowMenu(page: Page, id: string): Promise<void> {
  const row = rowFor(page, id);
  if ((await row.count()) !== 1) {
    throw new Error(`Studio output ${id} is not in the panel.`);
  }
  await row.hover();
  await row.locator(Selectors.studio.artifactMoreButton).click();
  await page.locator(Selectors.studio.artifactMenu).waitFor({ state: "visible", timeout: 5_000 });
}

function menuItem(page: Page, icon: string) {
  return page.locator(
    `${Selectors.studio.artifactMenu} [role="menuitem"]:has(mat-icon:text-is("${icon}"))`
  );
}

// ---------------------------------------------------------------------------
// Generate
// ---------------------------------------------------------------------------

export interface GenerateStudioOptions {
  type: StudioOutputType;
  /** Format name from STUDIO_FORMATS; omitted = the dialog's default. */
  format?: string;
  /** Focus / custom instructions typed into the dialog. */
  instructions?: string;
}

export interface GenerateStudioResult {
  output: StudioOutput;
}

export async function generateStudioOutput(
  page: Page,
  options: GenerateStudioOptions
): Promise<GenerateStudioResult> {
  const { type } = options;
  const instructions = options.instructions?.trim() || undefined;
  const formatIndex = resolveFormatIndex(type, options.format);
  if (type === "report" && formatIndex === 0 && !instructions) {
    throw new Error('Report format "custom" needs `instructions` describing the report.');
  }

  await ensureStudioPanel(page);
  const before = new Set((await readOutputsOnce(page)).map((o) => o.id));

  await page
    .locator(`${Selectors.studio.createTile}[data-artifact-type="${TYPE_CODES[type]}"]`)
    .click();
  const dialog = page.locator(Selectors.studio.dialog).first();
  await dialog.waitFor({ state: "visible", timeout: 10_000 });
  await safeSleep(page, 800);

  try {
    if (type === "report") {
      await fillReportDialog(page, formatIndex ?? 1, instructions);
    } else {
      if (formatIndex !== null) {
        await page
          .locator(Selectors.studio.dialogFormatRadio)
          .nth(formatIndex)
          .check({ force: true });
        await safeSleep(page, 300);
      }
      if (instructions) {
        if (type === "video") {
          await page.locator(Selectors.studio.dialogCustomTopic).click();
          await safeSleep(page, 400);
        }
        const field = page.locator(Selectors.studio.dialogTextarea).first();
        await field.waitFor({ state: "visible", timeout: 5_000 });
        await field.fill(instructions);
        await safeSleep(page, 300);
      }
    }

    const generate = page.locator(Selectors.studio.dialogGenerate).first();
    await waitForEnabled(page, generate, 10_000);
    await generate.click();
  } catch (err) {
    await page
      .locator(Selectors.studio.dialogClose)
      .first()
      .click({ timeout: 2_000 })
      .catch(() => undefined);
    throw err;
  }

  await dialog.waitFor({ state: "hidden", timeout: 15_000 }).catch(() => undefined);

  // The new row appears within a few seconds; it is the id we had not seen.
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const fresh = (await readOutputsOnce(page)).find(
      (o) => !before.has(o.id) && (o.type === type || o.type === "unknown")
    );
    if (fresh) {
      log.info(`  🎛️  Studio ${type} started (${fresh.id})`);
      return { output: fresh };
    }
    await safeSleep(page, 1_000);
  }
  const notice = await readNotice(page);
  throw new Error(
    `Clicked Generate for ${type}, but no new output appeared in the Studio panel` +
      (notice
        ? `. NotebookLM said: "${notice}"`
        : " (a daily generation limit may have been reached).")
  );
}

async function fillReportDialog(
  page: Page,
  templateIndex: number,
  instructions: string | undefined
): Promise<void> {
  // Format radio 1 = "Document", which offers the template cards.
  await page.locator(Selectors.studio.dialogFormatRadio).nth(1).check({ force: true });
  const card = page.locator(Selectors.studio.dialogTemplateCard).nth(templateIndex);
  await card.waitFor({ state: "visible", timeout: 10_000 });
  await safeSleep(page, 500);

  if (templateIndex === 0) {
    await card.locator(Selectors.studio.dialogTemplateSelect).click();
  } else if (instructions) {
    // The pencil opens the template's prompt for editing; append to it.
    await card.locator(Selectors.studio.dialogTemplateEdit).click();
  } else {
    await card.locator(Selectors.studio.dialogTemplateSelect).click();
    return;
  }
  const field = page.locator(Selectors.studio.dialogTextarea).first();
  await field.waitFor({ state: "visible", timeout: 5_000 });
  await safeSleep(page, 300);
  const current = templateIndex === 0 ? "" : await field.inputValue();
  await field.fill(current ? `${current.trimEnd()}\n\n${instructions}` : (instructions ?? ""));
  await safeSleep(page, 300);
}

async function waitForEnabled(
  page: Page,
  button: ReturnType<Page["locator"]>,
  timeoutMs: number
): Promise<void> {
  await button.waitFor({ state: "visible", timeout: timeoutMs });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await button.isEnabled().catch(() => false)) return;
    await safeSleep(page, 250);
  }
  throw new Error("The Generate button stayed disabled (a required choice may be missing).");
}

async function readNotice(page: Page): Promise<string | null> {
  const text = await page
    .locator("mat-snack-bar-container, .mat-mdc-snack-bar-container, mat-dialog-container")
    .first()
    .textContent({ timeout: 1_000 })
    .catch(() => null);
  return text ? text.replace(/\s+/g, " ").trim().slice(0, 300) : null;
}

/** Poll until an output is ready. Throws on timeout or if it disappears. */
export async function waitForStudioOutput(
  page: Page,
  id: string,
  timeoutMs: number
): Promise<StudioOutput> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = (await readOutputsOnce(page)).find((o) => o.id === id);
    if (!hit)
      throw new Error(`Studio output ${id} disappeared while generating (it may have failed).`);
    if (hit.status === "ready") return hit;
    await safeSleep(page, 5_000);
  }
  throw new Error(
    `Studio output ${id} was still generating after ${Math.round(timeoutMs / 1000)} s.`
  );
}

// ---------------------------------------------------------------------------
// Fetch content
// ---------------------------------------------------------------------------

export interface GetStudioOutputOptions {
  id?: string;
  type?: StudioOutputType;
  /** Absolute directory. Required for audio/video/infographic/slides; optional for text kinds. */
  destinationDir?: string;
  /** Slides only: "pdf" (default) or "pptx". */
  fileFormat?: "pdf" | "pptx";
}

export interface StudioOutputContent {
  output: StudioOutput;
  status: "generating" | "ready";
  /** Saved file (binary kinds, or the markdown when destinationDir was given). */
  filePath?: string;
  bytes?: number;
  /** Text kinds: the content rendered as markdown. */
  markdown?: string;
  /** Flashcards / quiz / mind map: the structured content NotebookLM ships. */
  data?: unknown;
  message?: string;
}

export function validateDestinationDir(dir: string | undefined): string {
  if (!dir || !dir.trim()) throw new Error("`destination_dir` is required for this output type.");
  const resolved = dir.trim();
  if (!path.isAbsolute(resolved)) {
    throw new Error(`destination_dir must be an absolute path, got "${dir}".`);
  }
  if (fs.existsSync(resolved) && !fs.statSync(resolved).isDirectory()) {
    throw new Error(`destination_dir exists and is not a directory: ${resolved}`);
  }
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

/** `name.ext` → first of `name.ext`, `name (1).ext`, … that does not exist. */
export function uniquePath(dir: string, fileName: string): string {
  const safe =
    Array.from(fileName, (ch) => (ch.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(ch) ? "_" : ch))
      .join("")
      .trim() || "notebooklm-output";
  const ext = path.extname(safe);
  const stem = safe.slice(0, safe.length - ext.length);
  let candidate = path.join(dir, safe);
  for (let n = 1; fs.existsSync(candidate); n++) {
    candidate = path.join(dir, `${stem} (${n})${ext}`);
  }
  return candidate;
}

export async function getStudioOutput(
  page: Page,
  options: GetStudioOutputOptions
): Promise<StudioOutputContent> {
  const output = selectStudioOutput(await listStudioOutputs(page), options);
  if (output.status === "generating") {
    return {
      output,
      status: "generating",
      message: "Still generating. Poll list_studio_outputs and try again when it is ready.",
    };
  }
  if (output.type === "unknown") {
    throw new Error(`Output ${output.id} is of an unsupported kind (${output.typeCode}).`);
  }

  if (studioContentKind(output.type) === "file") {
    const dir = validateDestinationDir(options.destinationDir);
    let icon: string = Selectors.studio.menuIcon.download;
    if (output.type === "slides") {
      icon =
        options.fileFormat === "pptx"
          ? Selectors.studio.menuIcon.downloadPptx
          : Selectors.studio.menuIcon.downloadPdf;
    } else if (output.type === "comic") {
      // Comics offer a PDF download only.
      if (options.fileFormat === "pptx") throw new Error("Comics download as PDF only.");
      icon = Selectors.studio.menuIcon.downloadPdf;
    } else if (options.fileFormat) {
      throw new Error("`file_format` only applies to slides.");
    }
    const saved = await downloadViaMenu(page, output.id, icon, dir);
    return { output, status: "ready", ...saved };
  }

  const { markdown, data } = await readTextArtifact(page, output);
  const result: StudioOutputContent = { output, status: "ready", markdown, data };
  if (options.destinationDir) {
    const dir = validateDestinationDir(options.destinationDir);
    const filePath = uniquePath(dir, `${output.title || output.type}.md`);
    fs.writeFileSync(filePath, markdown, "utf8");
    result.filePath = filePath;
    result.bytes = Buffer.byteLength(markdown);
  }
  return result;
}

const DOWNLOAD_TIMEOUT_MS = 240_000;

async function downloadViaMenu(
  page: Page,
  id: string,
  icon: string,
  dir: string
): Promise<{ filePath: string; bytes: number }> {
  const context = page.context();
  let onDownload: (d: Download) => void = () => undefined;
  const downloaded = new Promise<Download>((resolve) => {
    onDownload = resolve;
  });
  // Slides open a short-lived popup; listen on every page of the context.
  const onPage = (p: Page) => p.on("download", onDownload);
  page.on("download", onDownload);
  context.on("page", onPage);
  let timer: NodeJS.Timeout | undefined;
  try {
    await openRowMenu(page, id);
    const item = menuItem(page, icon);
    if ((await item.count()) === 0) {
      await page.keyboard.press("Escape").catch(() => undefined);
      throw new Error(`The menu of output ${id} has no "${icon}" download entry.`);
    }
    await item.click();
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`No download started within ${DOWNLOAD_TIMEOUT_MS / 1000} s.`)),
        DOWNLOAD_TIMEOUT_MS
      );
    });
    const download = await Promise.race([downloaded, timeout]);
    const target = uniquePath(dir, download.suggestedFilename());
    await download.saveAs(target);
    const failure = await download.failure();
    if (failure) throw new Error(`Download failed: ${failure}`);
    return { filePath: target, bytes: fs.statSync(target).size };
  } finally {
    if (timer) clearTimeout(timer);
    page.off("download", onDownload);
    context.off("page", onPage);
  }
}

function artifactUrl(page: Page, id: string): string {
  const url = new URL(page.url());
  const nb = url.pathname.match(/\/notebook\/([^/?#]+)/)?.[1];
  if (!nb) throw new Error(`Not on a notebook page: ${page.url()}`);
  return `${url.origin}/notebook/${nb}/artifact/${id}`;
}

async function readTextArtifact(
  page: Page,
  output: StudioOutput
): Promise<{ markdown: string; data?: unknown }> {
  const viewer = await page.context().newPage();
  try {
    await viewer.goto(artifactUrl(page, output.id), {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    if (output.type === "report") {
      const doc = viewer.locator(Selectors.studio.reportViewer).first();
      await doc.waitFor({ state: "visible", timeout: 30_000 });
      await safeSleep(viewer, 1_000);
      return { markdown: await reportToMarkdown(viewer) };
    }
    const data = await readAppData(viewer, 45_000);
    if (output.type === "flashcards") return { markdown: renderFlashcardsMarkdown(data), data };
    if (output.type === "quiz") return { markdown: renderQuizMarkdown(data), data };
    return { markdown: renderMindMapMarkdown(data), data };
  } finally {
    await viewer.close().catch(() => undefined);
  }
}

/** Find the sandboxed app frame and parse its `data-app-data` JSON. */
async function readAppData(viewer: Page, timeoutMs: number): Promise<unknown> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of viewer.frames()) {
      const raw = await frame
        .locator(Selectors.studio.appDataRoot)
        .first()
        .getAttribute("data-app-data", { timeout: 500 })
        .catch(() => null);
      if (raw) return JSON.parse(raw);
    }
    await safeSleep(viewer, 1_000);
  }
  throw new Error("The artifact viewer did not expose its content (layout may have changed).");
}

/** Convert the rendered report (`labs-tailwind-doc-viewer`) to markdown. */
async function reportToMarkdown(viewer: Page): Promise<string> {
  const blocks = await viewer
    .locator(Selectors.studio.reportViewer)
    .first()
    .evaluate((root) => {
      const result: { kind: "block" | "item"; text: string }[] = [];
      root.querySelectorAll(".paragraph, hr, table").forEach((el) => {
        if (el.tagName === "HR") {
          result.push({ kind: "block", text: "---" });
          return;
        }
        if (el.tagName === "TABLE") {
          const rows = Array.from(el.querySelectorAll("tr")).map((tr) =>
            Array.from(tr.querySelectorAll("th, td")).map((c) =>
              (c.textContent ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim()
            )
          );
          if (!rows.length) return;
          const lines = rows.map((r) => `| ${r.join(" | ")} |`);
          lines.splice(1, 0, `| ${rows[0].map(() => "---").join(" | ")} |`);
          result.push({ kind: "block", text: lines.join("\n") });
          return;
        }
        if (el.closest("table")) return;
        // Inline markup: bold, italics and links; everything else as text.
        let raw = "";
        for (const node of Array.from(el.childNodes)) {
          const part = node.textContent ?? "";
          const tag = node instanceof Element ? node.tagName.toLowerCase() : "";
          const pad = /\s$/.test(part) ? " " : "";
          if (!part.trim() || !tag) raw += part;
          else if (tag === "b" || tag === "strong") raw += `**${part.trim()}**${pad}`;
          else if (tag === "i" || tag === "em") raw += `*${part.trim()}*${pad}`;
          else if (tag === "a")
            raw += `[${part.trim()}](${node instanceof Element ? (node.getAttribute("href") ?? "") : ""})`;
          else raw += part;
        }
        const text = raw.replace(/\s+/g, " ").trim();
        if (!text) return;
        const level = el.className.match(/heading(\d)/)?.[1];
        if (level) {
          result.push({ kind: "block", text: `${"#".repeat(Number(level))} ${text}` });
        } else if (el.classList.contains("list-item")) {
          const ordered = el.closest("ol") !== null;
          result.push({ kind: "item", text: `${ordered ? "1." : "-"} ${text}` });
        } else {
          result.push({ kind: "block", text });
        }
      });
      return result;
    });
  let md = "";
  blocks.forEach((b, i) => {
    if (i > 0) md += b.kind === "item" && blocks[i - 1].kind === "item" ? "\n" : "\n\n";
    md += b.text;
  });
  return md + "\n";
}

// ---------------------------------------------------------------------------
// Renderers for the JSON content (pure; unit-tested)
// ---------------------------------------------------------------------------

interface ContentBlock {
  type?: string;
  content?: string;
}

function blocksToText(side: unknown): string {
  const blocks = (side as { flashcardContentBlock?: ContentBlock[] } | undefined)
    ?.flashcardContentBlock;
  if (!Array.isArray(blocks)) return "";
  return blocks
    .map((b) =>
      b.type === "text" || typeof b.content === "string" ? (b.content ?? "") : `[${b.type}]`
    )
    .join(" ")
    .trim();
}

export function renderFlashcardsMarkdown(data: unknown): string {
  const cards = (data as { flashcards?: { f?: unknown; b?: unknown }[] })?.flashcards;
  if (!Array.isArray(cards)) throw new Error("Unexpected flashcards data shape.");
  return (
    cards.map((c, i) => `### ${i + 1}. ${blocksToText(c.f)}\n\n${blocksToText(c.b)}`).join("\n\n") +
    "\n"
  );
}

interface QuizOption {
  text?: string;
  isCorrect?: boolean;
  rationale?: string;
}
interface QuizQuestion {
  type?: string;
  question?: string;
  hint?: string;
  answerOptions?: QuizOption[];
}

export function renderQuizMarkdown(data: unknown): string {
  const questions = (data as { quiz?: QuizQuestion[] })?.quiz;
  if (!Array.isArray(questions)) throw new Error("Unexpected quiz data shape.");
  return (
    questions
      .map((q, i) => {
        const lines = [`### ${i + 1}. ${q.question ?? ""}`];
        if (q.type === "multiple_select") lines.push("", "_Select all that apply._");
        lines.push("");
        (q.answerOptions ?? []).forEach((o, j) => {
          const letter = String.fromCharCode(65 + j);
          lines.push(`- ${letter}. ${o.text ?? ""}${o.isCorrect ? " ✅" : ""}`);
          if (o.rationale) lines.push(`  - ${o.rationale}`);
        });
        if (q.hint) lines.push("", `Hint: ${q.hint}`);
        return lines.join("\n");
      })
      .join("\n\n") + "\n"
  );
}

interface MindMapNode {
  name?: string;
  children?: MindMapNode[];
}

export function renderMindMapMarkdown(data: unknown): string {
  const root = data as MindMapNode;
  if (!root || typeof root.name !== "string") throw new Error("Unexpected mind map data shape.");
  const lines: string[] = [`# ${root.name}`, ""];
  const stack: { node: MindMapNode; depth: number }[] = (root.children ?? [])
    .map((node) => ({ node, depth: 0 }))
    .reverse();
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    lines.push(`${"  ".repeat(depth)}- ${node.name ?? ""}`);
    (node.children ?? [])
      .slice()
      .reverse()
      .forEach((child) => stack.push({ node: child, depth: depth + 1 }));
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export interface DeleteStudioResult {
  success: boolean;
  deleted?: StudioOutput;
  message?: string;
}

export async function deleteStudioOutput(page: Page, id: string): Promise<DeleteStudioResult> {
  const output = selectStudioOutput(await listStudioOutputs(page), { id });
  await openRowMenu(page, output.id);
  const item = menuItem(page, Selectors.studio.menuIcon.delete);
  if ((await item.count()) === 0) {
    await page.keyboard.press("Escape").catch(() => undefined);
    return { success: false, message: `Output ${output.id} has no delete entry in its menu.` };
  }
  await item.click();
  const confirm = page.locator(Selectors.studio.confirmButton).first();
  await confirm.waitFor({ state: "visible", timeout: 5_000 });
  await confirm.click();

  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    await safeSleep(page, 1_000);
    if ((await rowFor(page, output.id).count()) === 0) {
      log.info(`  🗑️  Deleted Studio output ${output.id} (${output.title})`);
      return { success: true, deleted: output };
    }
  }
  return {
    success: false,
    message: `Confirmed the deletion of ${output.id}, but it is still listed after 15 s.`,
  };
}
