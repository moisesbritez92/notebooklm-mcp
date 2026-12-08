/**
 * NotebookLM source ingestion (issue #25).
 *
 * Supported source types:
 *   - `url`  — website or YouTube link (NotebookLM crawls / transcribes it)
 *   - `text` — paste raw text (treated as a copied document)
 *   - `file` — upload a local file (PDF, Markdown, text, audio, image, …)
 *     through the dialog's native file chooser
 *
 * Google-Drive ingestion opens Google's own picker (separate iframe) and is
 * not wrapped yet.
 *
 * Also exposes `listSources` / `removeSource` for the sidebar source list.
 *
 * Robustness strategy (2026-05, ported from the Fork's content-manager.ts):
 *
 *   1. Capture the *expected notebook UUID* from the URL up-front. NotebookLM
 *      sometimes redirects pasted-text uploads to a freshly-created notebook;
 *      we detect that and surface a clear error.
 *
 *   2. Resolve the dialog state defensively: if a dialog is already open we
 *      use it; otherwise we click the sidebar "Add source" button. The
 *      `mat-dialog-container` anchor is set synchronously on mount, so we do not
 *      have to race the Material `.mdc-dialog--open` animation class.
 *
 *   3. Source-type buttons no longer ship with aria-labels — see
 *      selectors.ts for the icon-/text-based anchors.
 *
 *   4. Insert verification is COUNT-BASED: snapshot
 *      `.single-source-container` count before the submit click, then poll
 *      after the dialog closes (up to 90 s — URL crawls are slow).
 */

import fs from "node:fs";
import path from "node:path";
import type { Page } from "patchright";
import { Selectors, joinAlt } from "./selectors.js";
import { safeSleep, isRecoverable } from "../browser/watchdog.js";
import { log } from "../utils/logger.js";

export type SourceType = "url" | "text" | "file";

export interface AddSourceInput {
  type: SourceType;
  /**
   * URL when `type === "url"`, raw text when `type === "text"`, absolute
   * local file path when `type === "file"`.
   */
  content: string;
  /** Optional title shown in the source list. NotebookLM uses a default if omitted. */
  title?: string;
}

export interface AddSourceResult {
  success: boolean;
  type: SourceType;
  sourceCountBefore: number;
  sourceCountAfter: number;
  message?: string;
}

export async function addSource(page: Page, input: AddSourceInput): Promise<AddSourceResult> {
  const initialUrl = page.url();
  const expectedUuid = initialUrl.match(/notebook\/([a-f0-9-]+)/)?.[1];
  log.info(`📄 [add_source] type=${input.type} target_uuid=${expectedUuid ?? "?"}`);

  if (input.type === "file") {
    const problem = validateUploadPath(input.content);
    if (problem) {
      return {
        success: false,
        type: input.type,
        sourceCountBefore: 0,
        sourceCountAfter: 0,
        message: problem,
      };
    }
  }

  try {
    // 1. Open the Add-source dialog (or use one that's already open).
    await openAddSourceOverlay(page);

    let before: number;
    if (input.type === "file") {
      // 2–5 (file). The upload starts as soon as the chooser receives the
      // file — there is no separate Insert step.
      before = await countSources(page);
      log.info(`  📊 source count before upload: ${before}`);
      await uploadFile(page, input.content);
    } else {
      // 2. Pick the source type if there is a picker. Some overlay variants
      //    drop straight into an input field; pickSourceType is a no-op then.
      await pickSourceType(page, input.type);

      // 3. Fill the content + optional title.
      await fillSourceContent(page, input);

      // 4. Snapshot the source count *before* submitting. The Fork captures it
      //    here (dialog still open, sidebar list not yet updated) so the
      //    post-close poll can detect a real increment.
      before = await countSources(page);
      log.info(`  📊 source count before submit: ${before}`);

      // 5. Click the primary "Insert" / "Hinzufügen" button.
      await confirmInsert(page);
    }

    // 6. Wait for the dialog to animate away. NotebookLM doesn't append the
    //    new sidebar entry until the modal is fully gone.
    await waitForOverlayToClose(page);

    // 7. UUID redirect check: pasted-text uploads occasionally land in a new
    //    "Untitled notebook" instead of the target. Catch that here so the
    //    caller sees a useful error instead of a phantom success.
    if (expectedUuid) {
      const currentUrl = page.url();
      const currentUuid = currentUrl.match(/notebook\/([a-f0-9-]+)/)?.[1];
      if (currentUuid && currentUuid !== expectedUuid) {
        log.error(`  ❌ Notebook redirect: expected ${expectedUuid}, got ${currentUuid}`);
        return {
          success: false,
          type: input.type,
          sourceCountBefore: before,
          sourceCountAfter: before,
          message:
            `NotebookLM redirected to a different notebook (${currentUuid}) instead of ` +
            `the target (${expectedUuid}). This is a known quirk for pasted-text uploads — ` +
            `the source landed in a new "Untitled notebook".`,
        };
      }
    }

    // 8. Poll the source count for up to 90 s; URL crawls and large pastes
    //    can take a while to materialise as a sidebar entry.
    const after = await waitForSourceCountIncrease(page, before, 90_000);

    if (after > before) {
      log.success(`  ✅ source added (count ${before} → ${after})`);
      return {
        success: true,
        type: input.type,
        sourceCountBefore: before,
        sourceCountAfter: after,
      };
    }

    // 9. Last-ditch: maybe an error toast surfaced; surface it verbatim.
    const errorText = await readDialogError(page);
    return {
      success: false,
      type: input.type,
      sourceCountBefore: before,
      sourceCountAfter: after,
      message:
        errorText ||
        "Source dialog completed but the source list did not grow within 90 s. " +
          "Either NotebookLM is still crawling/indexing or the upload silently failed.",
    };
  } catch (err) {
    if (isRecoverable(err)) throw err;
    log.warning(`  ⚠️  add_source failed: ${err}`);
    return {
      success: false,
      type: input.type,
      sourceCountBefore: 0,
      sourceCountAfter: 0,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Count sources in the sidebar via two independent anchors:
 *
 *   1. `.single-source-container` — the per-row sidebar element. Most
 *      direct, but only present once the sidebar has hydrated.
 *
 *   2. `.cover-subtitle-source-count` — a header label of the form
 *      `"3 Quellen"` / `"3 sources"`. Robust to a collapsed or partially
 *      hydrated sidebar because it lives in the chat header instead.
 *
 * We return whichever produces a higher count; mismatches between the two
 * usually mean the sidebar hasn't caught up yet, in which case the header
 * is the authoritative ground truth.
 */
export async function countSources(page: Page): Promise<number> {
  let containerCount = 0;
  try {
    containerCount = await page.locator(Selectors.sources.sourceContainer).count();
  } catch {
    /* fall through */
  }

  let headerCount = 0;
  try {
    const headerText = await page
      .locator(".cover-subtitle-source-count")
      .first()
      .textContent({ timeout: 500 })
      .catch(() => null);
    const match = headerText?.match(/(\d+)/);
    if (match) headerCount = parseInt(match[1], 10);
  } catch {
    /* ignore */
  }

  return Math.max(containerCount, headerCount);
}

/**
 * Open the Add-source modal. Order of attempts:
 *   1. Dialog already open → use it (auto-modal on fresh notebooks).
 *   2. Click the sidebar "Add source" button.
 *   3. Last resort: navigate to `?addSource=true`, which auto-opens.
 */
async function openAddSourceOverlay(page: Page): Promise<void> {
  if (await isOverlayVisible(page)) {
    log.info("  ✅ Add-source dialog already open, reusing");
    return;
  }

  // Try the sidebar button first — fastest path on a populated notebook.
  try {
    await page.locator(joinAlt(Selectors.sources.addButton)).first().click({ timeout: 5_000 });
    await page
      .locator(Selectors.sources.overlayPane)
      .first()
      .waitFor({ state: "visible", timeout: 8_000 });
    return;
  } catch (err) {
    log.warning(
      `  ⚠️  Add-source button click failed (${err}), trying ?addSource=true URL fallback`
    );
  }

  // URL fallback — useful when the sidebar button is hidden or covered.
  const url = page.url();
  if (url && /\/notebook\//.test(url) && !url.includes("addSource=true")) {
    const u = new URL(url);
    u.searchParams.set("addSource", "true");
    await page.goto(u.toString(), { waitUntil: "domcontentloaded", timeout: 15_000 });
    await page
      .locator(Selectors.sources.overlayPane)
      .first()
      .waitFor({ state: "visible", timeout: 10_000 });
    return;
  }

  throw new Error('Could not open the "Add source" dialog');
}

async function isOverlayVisible(page: Page): Promise<boolean> {
  return page
    .locator(Selectors.sources.overlayPane)
    .first()
    .isVisible({ timeout: 500 })
    .catch(() => false);
}

async function pickSourceType(page: Page, type: "url" | "text"): Promise<void> {
  const candidates =
    type === "url" ? Selectors.sources.sourceTypeUrl : Selectors.sources.sourceTypeText;
  const overlay = page.locator(Selectors.sources.overlayPane).first();
  for (const sel of candidates) {
    const target = overlay.locator(sel).first();
    if (await target.isVisible({ timeout: 1_000 }).catch(() => false)) {
      await target.click();
      // Sub-dialog needs a moment to hydrate before we type.
      await safeSleep(page, 500);
      return;
    }
  }
  // Older overlays drop straight to the input (no type picker) — that's fine.
}

async function fillSourceContent(page: Page, input: AddSourceInput): Promise<void> {
  const overlay = page.locator(Selectors.sources.overlayPane).first();

  // Wait for the overlay to actually contain a textarea (the picker swap is
  // animated, so a tight 500 ms wait beats a busy poll).
  await safeSleep(page, 500);

  const inputCandidates = [
    ...(input.type === "url" ? [Selectors.sources.urlTextarea] : []),
    Selectors.sources.overlayTextarea,
    Selectors.sources.overlayInput,
    `${Selectors.sources.overlayPane} textarea:not(.query-box-input):not(.query-box-textarea)`,
  ];

  let target = null;
  for (const sel of inputCandidates) {
    const candidate = page.locator(sel).first();
    if (await candidate.isVisible({ timeout: 2_000 }).catch(() => false)) {
      target = candidate;
      break;
    }
  }

  if (!target) {
    throw new Error(
      "Could not find an input field inside the Add-source overlay. " +
        "NotebookLM UI may have changed — please file an issue."
    );
  }

  // Title goes in a separate input when one is present; otherwise we prefix
  // it onto the text content (Fork's fallback for older overlays).
  let body = input.content;
  if (input.title && input.type === "text") {
    let titleInputFound = false;
    const titleSelectors = [
      'input[placeholder*="title" i]',
      'input[placeholder*="name" i]',
      'input[name="title"]',
      `${Selectors.sources.overlayPane} input[type="text"]:not([readonly])`,
    ];
    for (const sel of titleSelectors) {
      const candidate = overlay.locator(sel).first();
      if (await candidate.isVisible({ timeout: 500 }).catch(() => false)) {
        await candidate.fill(input.title).catch(() => undefined);
        titleInputFound = true;
        break;
      }
    }
    if (!titleInputFound) {
      body = `${input.title}\n\n${input.content}`;
    }
  }

  await target.fill(body);
  // Small settle delay before clicking submit; Material's primary button
  // briefly stays disabled after `fill()` while validators run.
  await safeSleep(page, 300);
}

async function confirmInsert(page: Page): Promise<void> {
  const overlay = page.locator(Selectors.sources.overlayPane).first();
  for (const sel of Selectors.sources.insertConfirm) {
    const btn = overlay.locator(sel).first();
    if (await btn.isVisible({ timeout: 1_000 }).catch(() => false)) {
      const disabled = await btn.isDisabled().catch(() => false);
      if (disabled) continue;
      await btn.click();
      log.info(`  ✅ submit clicked (selector: ${sel})`);
      return;
    }
  }
  // Fallback: pressing Enter in many flows submits the form.
  log.warning("  ⚠️  No insert button matched, pressing Enter as fallback");
  await page.keyboard.press("Enter");
}

/**
 * Wait until the Add-source modal animates away. NotebookLM only appends the
 * new sidebar entry once the modal is fully gone, so we *must* wait here.
 */
async function waitForOverlayToClose(page: Page, timeoutMs: number = 30_000): Promise<void> {
  await page
    .locator(Selectors.sources.overlayPane)
    .first()
    .waitFor({ state: "hidden", timeout: timeoutMs })
    .catch(() => undefined);
}

async function waitForSourceCountIncrease(
  page: Page,
  before: number,
  timeoutMs: number = 90_000
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const current = await countSources(page);
    if (current > before) return current;
    await safeSleep(page, 500);
  }
  return await countSources(page);
}

/**
 * Look for an error toast / `[role="alert"]` describing why the upload
 * failed. We filter against Material-icon-name leakage (e.g. `more_vert`),
 * which would otherwise produce nonsense error strings.
 */
async function readDialogError(page: Page): Promise<string | null> {
  const errorSelectors = [
    '[role="alert"]:visible',
    ".error-message:visible",
    ".mdc-snackbar--open",
  ];
  const ICON_LEAKS = ["more_vert", "more_horiz", "open_in_new", "content_copy"];

  for (const sel of errorSelectors) {
    try {
      const el = page.locator(sel).first();
      if (!(await el.isVisible({ timeout: 300 }).catch(() => false))) continue;
      const txt = (await el.textContent({ timeout: 1_000 }).catch(() => null))?.trim();
      if (!txt || txt.length > 240) continue;
      if (ICON_LEAKS.some((leak) => txt.includes(leak))) continue;
      return txt;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Pre-flight check for `type: "file"` so a bad path fails fast, before a
 * browser page is touched. Returns an error message, or null when OK.
 */
export function validateUploadPath(filePath: string): string | null {
  if (!filePath?.trim()) return "`content` must be the path of the file to upload.";
  if (!path.isAbsolute(filePath)) {
    return `File path must be absolute (the server may run in a different working directory): ${filePath}`;
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return `File not found: ${filePath}`;
  }
  if (!stat.isFile()) return `Not a regular file: ${filePath}`;
  if (stat.size === 0) return `File is empty: ${filePath}`;
  return null;
}

/**
 * Click the "Upload files" source type and hand the file to the native
 * chooser it opens. The `<input type=file>` is created on click, so the
 * chooser event is the only reliable hook.
 */
async function uploadFile(page: Page, filePath: string): Promise<void> {
  const overlay = page.locator(Selectors.sources.overlayPane).first();
  for (const sel of Selectors.sources.sourceTypeFile) {
    const button = overlay.locator(sel).first();
    if (!(await button.isVisible({ timeout: 1_000 }).catch(() => false))) continue;
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 10_000 }),
      button.click(),
    ]);
    await chooser.setFiles(filePath);
    log.info(`  📤 file handed to chooser: ${path.basename(filePath)}`);
    return;
  }
  throw new Error(
    'Could not find the "Upload files" button in the Add-source dialog. ' +
      "NotebookLM UI may have changed — please file an issue."
  );
}

export interface SourceEntry {
  /** 1-based position in the sidebar list (top to bottom). */
  index: number;
  /** Title as shown in the sidebar (NotebookLM truncates long titles with "…"). */
  title: string;
  /**
   * Material-Symbols name of the row's type icon — e.g. `markdown`,
   * `picture_as_pdf`, `description` (pasted text). Empty for web pages,
   * which show the site's favicon instead.
   */
  icon: string;
  /** Whether the source is included in chat context (sidebar checkbox). */
  selected: boolean;
}

/**
 * Read the sidebar source list. Waits briefly for the sidebar to hydrate:
 * right after navigation the header count can already say "3 sources"
 * while the rows are still rendering.
 */
export async function listSources(page: Page, timeoutMs: number = 15_000): Promise<SourceEntry[]> {
  await page
    .locator(joinAlt(Selectors.sources.addButton))
    .first()
    .waitFor({ state: "visible", timeout: timeoutMs })
    .catch(() => undefined);

  const deadline = Date.now() + timeoutMs;
  let rows: SourceEntry[] = [];
  let previousKey = "";
  while (Date.now() < deadline) {
    rows = await readSourceRows(page);
    const headerCount = await readHeaderCount(page);
    const hydrated = headerCount === null || rows.length >= headerCount;
    // The list re-sorts while it hydrates (`source-sorting-enabled`), so
    // require the same titles in the same order across two reads — not just
    // the same length — and consistency with the header count.
    const key = JSON.stringify(rows.map((r) => r.title));
    if (hydrated && key === previousKey) return rows;
    previousKey = key;
    await safeSleep(page, 750);
  }
  return rows;
}

async function readSourceRows(page: Page): Promise<SourceEntry[]> {
  const s = Selectors.sources;
  return page
    .locator(s.sourceContainer)
    .evaluateAll(
      (els, sel) =>
        els.map((el, i) => {
          const titleEl = el.querySelector(sel.title);
          const checkbox = el.querySelector(sel.checkbox) as HTMLInputElement | null;
          return {
            index: i + 1,
            title: (titleEl?.getAttribute("aria-label") || titleEl?.textContent || "").trim(),
            icon: (el.querySelector(sel.icon)?.textContent || "").trim(),
            selected: checkbox ? checkbox.checked : true,
          };
        }),
      { title: s.sourceRowTitle, icon: s.sourceRowIcon, checkbox: s.sourceRowCheckbox }
    )
    .catch(() => []);
}

async function readHeaderCount(page: Page): Promise<number | null> {
  const text = await page
    .locator(Selectors.sources.sourceCountIndicator)
    .first()
    .textContent({ timeout: 500 })
    .catch(() => null);
  const match = text?.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

export interface RemoveSourceInput {
  /** Title (or unique part of it) as returned by `listSources`. */
  title?: string;
  /** 1-based index as returned by `listSources`. */
  index?: number;
}

export interface RemoveSourceResult {
  success: boolean;
  removed?: SourceEntry;
  sourceCountBefore: number;
  sourceCountAfter: number;
  message?: string;
}

/**
 * Pick the row a `RemoveSourceInput` refers to. Exact title match wins
 * (case-insensitive); otherwise the query must match exactly one title as a
 * substring. Ambiguity is an error — deleting the wrong source is not
 * recoverable.
 */
export function resolveSourceTarget(
  rows: SourceEntry[],
  input: RemoveSourceInput
): { entry: SourceEntry } | { error: string } {
  if (input.index !== undefined) {
    const entry = rows.find((r) => r.index === input.index);
    if (!entry) {
      return { error: `No source at index ${input.index}; the notebook has ${rows.length}.` };
    }
    if (input.title && !matches(entry.title, input.title)) {
      return {
        error: `Source ${input.index} is "${entry.title}", which does not match "${input.title}". Refusing to delete.`,
      };
    }
    return { entry };
  }
  const query = input.title?.trim();
  if (!query) return { error: "Pass `title` or `index` to choose the source to remove." };

  const lower = query.toLowerCase();
  const exact = rows.filter((r) => stripEllipsis(r.title).toLowerCase() === lower);
  const candidates = exact.length > 0 ? exact : rows.filter((r) => matches(r.title, query));
  if (candidates.length === 1) return { entry: candidates[0] };
  if (candidates.length === 0) {
    return {
      error:
        `No source matches "${query}". Sources: ` +
        rows.map((r) => `${r.index}. ${r.title}`).join("; "),
    };
  }
  return {
    error:
      `"${query}" matches ${candidates.length} sources — pass \`index\` instead: ` +
      candidates.map((r) => `${r.index}. ${r.title}`).join("; "),
  };
}

/** Escape a value for use inside a double-quoted CSS attribute selector. */
function cssEscapeAttr(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function stripEllipsis(title: string): string {
  return title.replace(/…$/, "").trim();
}

/** Case-insensitive match that tolerates the UI's "…" truncation on either side. */
function matches(title: string, query: string): boolean {
  const t = stripEllipsis(title).toLowerCase();
  const q = stripEllipsis(query).toLowerCase();
  return t.includes(q) || (title.endsWith("…") && q.startsWith(t));
}

/**
 * Delete one source through its row menu → "Delete source" → confirm.
 *
 * Safety: the sidebar re-sorts while it hydrates, so a row is never
 * addressed by position. It is located by its title at click time, the
 * confirmation dialog ("Delete <name>?") must name that source before the
 * delete is confirmed, and success means that title disappeared.
 */
export async function removeSource(
  page: Page,
  input: RemoveSourceInput
): Promise<RemoveSourceResult> {
  const rows = await listSources(page);
  const before = rows.length;
  const target = resolveSourceTarget(rows, input);
  if ("error" in target) {
    return {
      success: false,
      sourceCountBefore: before,
      sourceCountAfter: before,
      message: target.error,
    };
  }
  const { entry } = target;
  const fail = (message: string, after = before): RemoveSourceResult => ({
    success: false,
    sourceCountBefore: before,
    sourceCountAfter: after,
    message,
  });
  if (rows.filter((r) => r.title === entry.title).length > 1) {
    return fail(
      `Several sources are titled "${entry.title}"; they cannot be told apart safely. ` +
        "Rename or delete one in the NotebookLM UI."
    );
  }
  log.info(`🗑️  [remove_source] #${entry.index} "${entry.title}"`);

  const s = Selectors.sources;
  try {
    const row = page.locator(s.sourceContainer).filter({
      has: page.locator(`${s.sourceRowTitle}[aria-label="${cssEscapeAttr(entry.title)}"]`),
    });
    const matching = await row.count();
    if (matching !== 1) {
      return fail(`Could not locate "${entry.title}" in the source list (found ${matching}).`);
    }
    await row.hover();
    await row.locator(s.sourceRowMoreButton).first().click({ timeout: 5_000 });
    await page.locator(s.sourceMenuDelete).first().click({ timeout: 5_000 });

    // The confirmation names the source ("Delete mcp-test-file.md?"). Abort
    // unless it names the one we meant to delete.
    const heading = await page
      .locator(`${s.overlayPane} ${s.deleteDialogTitle}`)
      .first()
      .textContent({ timeout: 5_000 })
      .catch(() => null);
    const expected = entry.title.replace(/…$/, "").trim().toLowerCase();
    if (!heading || !heading.toLowerCase().includes(expected)) {
      await page.keyboard.press("Escape").catch(() => undefined);
      return fail(
        `Aborted: the confirmation dialog said "${heading?.trim() ?? "(none)"}", ` +
          `which does not name "${entry.title}". Nothing was deleted.`
      );
    }
    await page.locator(s.deleteConfirm).first().click({ timeout: 5_000 });
    await waitForOverlayToClose(page, 10_000);

    const deadline = Date.now() + 20_000;
    let remaining = rows;
    while (Date.now() < deadline) {
      remaining = await readSourceRows(page);
      if (!remaining.some((r) => r.title === entry.title)) break;
      await safeSleep(page, 500);
    }
    const after = remaining.length;
    if (!remaining.some((r) => r.title === entry.title)) {
      log.success(`  ✅ source removed (count ${before} → ${after})`);
      return { success: true, removed: entry, sourceCountBefore: before, sourceCountAfter: after };
    }
    return fail(`Delete was confirmed but "${entry.title}" is still listed after 20 s.`, after);
  } catch (err) {
    if (isRecoverable(err)) throw err;
    // Leave no menu or dialog open for the next call on this session.
    await page.keyboard.press("Escape").catch(() => undefined);
    return {
      success: false,
      sourceCountBefore: before,
      sourceCountAfter: before,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
