/**
 * Account-level notebook operations on the NotebookLM home page
 * (notebook.google.com): list the notebooks that exist in the signed-in
 * Google account, and create a new one.
 *
 * These complement the *local* library (`src/library/`), which only knows
 * the notebooks a user registered with `add_notebook`.
 *
 * Verified 2026-12 against the "Gemini Notebook" home layout (ES locale);
 * every anchor is a class, test id or URL pattern, so the code is
 * language-independent.
 */

import type { Page } from "patchright";
import { Selectors } from "./selectors.js";
import { safeSleep } from "../browser/watchdog.js";
import { log } from "../utils/logger.js";

export const NOTEBOOK_HOME_URL = "https://notebook.google.com/";

export interface AccountNotebook {
  /** Notebook UUID from its URL. */
  id: string;
  url: string;
  title: string;
  /** Sources count from the card subtitle; null when the card shows none. */
  sourceCount: number | null;
  /** Card subtitle as displayed, e.g. "3 dic 2026 · 36 fuentes" (locale-dependent). */
  subtitle: string;
  /** False for notebooks shared with the user (seen only outside "My notebooks"). */
  owned: boolean;
}

/** Extract the notebook UUID from a NotebookLM URL or path. */
export function notebookIdFromUrl(url: string): string | null {
  return url.match(/\/notebook\/([a-f0-9-]{36})/i)?.[1]?.toLowerCase() ?? null;
}

async function openHome(page: Page): Promise<void> {
  await page.goto(NOTEBOOK_HOME_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
  if (/accounts\.google\.com/.test(page.url())) {
    throw new Error("Not signed in to Google. Run setup_auth first.");
  }
  // Wait for either a notebook card or the "new notebook" button (empty account).
  await page
    .locator(`${Selectors.home.notebookCard}, ${Selectors.home.newNotebookButton}`)
    .first()
    .waitFor({ state: "visible", timeout: 30_000 });
}

/**
 * List every notebook in the account.
 *
 * Two home views are merged: the "My notebooks" tab is complete (it also
 * shows empty notebooks) but has only the user's own; the default "All"
 * view's "see all" page lists recent notebooks including shared ones, and
 * is capped. Notebooks seen only in "All" are reported with `owned: false`.
 */
export async function listAccountNotebooks(page: Page): Promise<AccountNotebook[]> {
  await openHome(page);

  const seeAll = page.locator(Selectors.home.seeAllButton).first();
  if (await seeAll.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await seeAll.click();
    await safeSleep(page, 1_500);
  }
  const recent = await readCards(page);

  let mine: RawCard[] | null = null;
  const tabs = page.locator(Selectors.home.homeTabs);
  const mineTab = tabs.nth(Selectors.home.myNotebooksTabIndex);
  if ((await tabs.count()) >= 3 && (await mineTab.isVisible().catch(() => false))) {
    await mineTab.click();
    for (let i = 0; i < 20; i++) {
      if ((await mineTab.getAttribute("aria-selected").catch(() => null)) === "true") break;
      await safeSleep(page, 250);
    }
    await safeSleep(page, 1_500);
    mine = await readCards(page);
  }

  const notebooks = new Map<string, AccountNotebook>();
  const add = (cards: RawCard[], owned: boolean) => {
    for (const r of cards) {
      const id = notebookIdFromUrl(r.href);
      if (!id || notebooks.has(id)) continue;
      const count = r.sources.match(/\d+/)?.[0];
      notebooks.set(id, {
        id,
        url: `${NOTEBOOK_HOME_URL}notebook/${id}`,
        title: r.title,
        sourceCount: count ? parseInt(count, 10) : null,
        subtitle: r.subtitle,
        owned,
      });
    }
  };
  // Without the "My notebooks" tab, ownership is unknown: report as owned.
  add(mine ?? recent, true);
  if (mine) add(recent, false);

  log.info(`📚 [account] ${notebooks.size} notebooks found`);
  return [...notebooks.values()];
}

interface RawCard {
  href: string;
  title: string;
  subtitle: string;
  sources: string;
}

/** Scroll until the card count is stable, then read every card. */
async function readCards(page: Page): Promise<RawCard[]> {
  const h = Selectors.home;
  let previous = -1;
  for (let i = 0; i < 20; i++) {
    const count = await page.locator(h.notebookCard).count();
    if (count === previous) break;
    previous = count;
    await page.mouse.wheel(0, 4_000).catch(() => undefined);
    await safeSleep(page, 750);
  }
  return page.locator(h.notebookCard).evaluateAll(
    (cards, sel) =>
      cards.map((card) => {
        const link = card.querySelector(sel.link) as HTMLAnchorElement | null;
        const parts = Array.from(card.querySelectorAll(sel.subtitlePart)).map((p) =>
          (p.textContent || "").trim()
        );
        return {
          href: link?.getAttribute("href") || "",
          title: (card.querySelector(sel.title)?.textContent || "").trim(),
          subtitle: parts.filter(Boolean).join(" · "),
          sources: (card.querySelector(sel.sourcesPart)?.textContent || "").trim(),
        };
      }),
    {
      link: h.cardLink,
      title: h.cardTitle,
      subtitlePart: h.cardSubtitlePart,
      sourcesPart: h.cardSourcesPart,
    }
  );
}

/**
 * Create a new, empty notebook and give it a title. Returns its id and URL.
 */
export async function createNotebook(
  page: Page,
  title: string
): Promise<{ id: string; url: string; title: string }> {
  const name = title.trim();
  if (!name) throw new Error("`title` must not be empty.");

  await openHome(page);
  await page.locator(Selectors.home.newNotebookButton).first().click({ timeout: 10_000 });
  await page.waitForURL(/\/notebook\/[a-f0-9-]{36}/i, { timeout: 30_000 });
  const id = notebookIdFromUrl(page.url());
  if (!id) throw new Error(`Unexpected URL after creating a notebook: ${page.url()}`);
  log.info(`🆕 [account] created notebook ${id}`);

  // A fresh notebook opens its add-source dialog; close it to reach the title.
  await closeAddSourceDialog(page);

  const url = `${NOTEBOOK_HOME_URL}notebook/${id}`;
  // The rename is saved asynchronously after the field loses focus; the
  // label updates locally before that. Verify against a reloaded page and
  // retry once with a longer wait.
  let shown = "";
  for (const settleMs of [2_000, 5_000]) {
    const input = page.locator(Selectors.notebook.titleInput).first();
    await input.click({ timeout: 10_000 });
    await input.fill(name);
    await input.press("Enter");
    await input.blur().catch(() => undefined);
    await safeSleep(page, settleMs);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30_000 });
    await closeAddSourceDialog(page);
    shown = await readTitle(page);
    if (shown === name) break;
    log.warning(`  ⚠️  title not saved yet (shows "${shown}"), retrying`);
  }
  if (shown !== name) {
    throw new Error(
      `Notebook ${url} was created, but renaming it to "${name}" could not be confirmed ` +
        `(title shows "${shown}"). Rename it in the NotebookLM UI.`
    );
  }
  return { id, url, title: name };
}

async function closeAddSourceDialog(page: Page): Promise<void> {
  const dialog = page.locator(Selectors.sources.overlayPane).first();
  if (await dialog.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
  }
}

async function readTitle(page: Page): Promise<string> {
  const label = page.locator(Selectors.notebook.titleLabel).first();
  await label.waitFor({ timeout: 15_000 }).catch(() => undefined);
  return ((await label.textContent().catch(() => "")) || "").trim();
}
