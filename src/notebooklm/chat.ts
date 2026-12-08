/**
 * NotebookLM chat extraction with streaming-stability detection.
 *
 * Replaces the legacy `waitForLatestAnswer()` (issue #43). Old logic gated on
 * `div.thinking-message`, which Google removed; calls timed out even though
 * the answer was visible. New logic only relies on the answer container itself
 * and treats text as final once it has been *stable* across N consecutive
 * polls (default 3). That makes the wait robust to UI churn and Material-icon
 * leaks (`more_vert`, `more_horiz`, …) which would otherwise destabilise the
 * extracted text.
 *
 * Companion fixes:
 * - issue #14 / #27 — timeout is fully configurable per call
 * - issue #16    — bounded polls + sleep fallback to defuse zombie pages
 * - issue #28    — sanitisation strips UI-control labels before delivery
 */

import type { Page } from "patchright";
import { Selectors } from "./selectors.js";
import { isRecoverable, pageIsAlive, safeSleep } from "../browser/watchdog.js";

/**
 * Loading-state phrases NotebookLM streams into the answer container before
 * the real response arrives. The stability detector would otherwise lock
 * onto these (they're "stable" while Gemini still thinks). Coverage spans
 * the eight major NotebookLM locales (EN, DE, FR, ES, PT, IT, NL, JA).
 */
const PLACEHOLDER_SNIPPETS = [
  // English
  "answer is being created",
  "answer is being generated",
  "creating answer",
  "generating answer",
  "getting the context",
  "getting the gist",
  "loading",
  "please wait",
  "looking for clues",
  "reading full chapters",
  "examining the specifics",
  "checking the scope",
  "opening your notes",
  "analyzing your files",
  "searching your docs",
  "scanning sources",
  "reviewing content",
  "processing request",
  "parsing the data",
  "gathering the facts",
  "thinking",
  "searching",
  // German
  "antwort wird erstellt",
  "antwort wird generiert",
  "wird erstellt",
  "wird generiert",
  "lädt",
  "wird geladen",
  "bitte warten",
  "quellen werden gescannt",
  "kontext wird abgerufen",
  "denke nach",
  // French
  "analyse en cours",
  "génération en cours",
  "réponse en cours",
  "chargement en cours",
  "veuillez patienter",
  "recherche en cours",
  // Spanish
  "generando respuesta",
  "creando respuesta",
  "cargando",
  "espere por favor",
  "buscando",
  "analizando",
  // Italian
  "generazione della risposta",
  "creazione della risposta",
  "caricamento",
  "attendere",
  "ricerca in corso",
  "analisi in corso",
  // Portuguese
  "gerando resposta",
  "criando resposta",
  "carregando",
  "por favor aguarde",
  "procurando",
  "analisando",
  // Dutch
  "antwoord wordt gegenereerd",
  "antwoord wordt gemaakt",
  "laden",
  "even geduld",
  "zoeken",
  "analyseren",
  // Japanese
  "回答を生成しています",
  "読み込み中",
  "お待ちください",
  "検索中",
  "分析中",
];

const ERROR_SNIPPETS = [
  // English
  "the system could not respond",
  "the system failed",
  "an error occurred",
  "try again later",
  // German
  "das system konnte keine antwort erstellen",
  "das system konnte nicht antworten",
  "es ist ein fehler aufgetreten",
  "versuche es später erneut",
  "versuchen sie es später erneut",
  // French
  "le système n'a pas pu répondre",
  "le système n'a pas réussi",
  "une erreur est survenue",
  "réessayez plus tard",
  // Spanish
  "el sistema no pudo responder",
  "ha ocurrido un error",
  "vuelve a intentarlo más tarde",
  "inténtalo de nuevo más tarde",
  // Italian
  "il sistema non è riuscito a rispondere",
  "si è verificato un errore",
  "riprova più tardi",
  // Portuguese
  "o sistema não pôde responder",
  "ocorreu um erro",
  "tente novamente mais tarde",
  // Dutch
  "het systeem kon niet reageren",
  "er is een fout opgetreden",
  "probeer het later opnieuw",
  // Japanese
  "システムが応答できませんでした",
  "エラーが発生しました",
  "後でもう一度お試しください",
];

const RATE_LIMIT_MESSAGES = [
  // English
  "daily discussion limit",
  "daily limit reached",
  "query limit reached",
  "rate limit exceeded",
  // German
  "tägliches diskussionslimit",
  "tageslimit erreicht",
  "ratenlimit überschritten",
  // French
  "vous avez atteint la limite quotidienne",
  "limite quotidienne de discussions",
  "limite quotidienne atteinte",
  // Spanish
  "límite diario alcanzado",
  "has alcanzado el límite diario",
  // Italian
  "limite giornaliero raggiunto",
  "hai raggiunto il limite giornaliero",
  // Portuguese
  "limite diário atingido",
  "você atingiu o limite diário",
  // Dutch
  "daglimiet bereikt",
  // Japanese
  "1日あたりの上限に達しました",
];

/**
 * Loading placeholders and system notices are short single-sentence strings.
 * Matching their snippets inside a long text would misclassify real answers
 * that merely *mention* a word like "loading" or "an error occurred" — a
 * placeholder match then loops until timeout, an error match returns a
 * half-streamed answer. Only texts up to these lengths are classified.
 */
const PLACEHOLDER_MAX_LENGTH = 80;
const NOTICE_MAX_LENGTH = 200;

function isPlaceholder(text: string): boolean {
  if (text.length > PLACEHOLDER_MAX_LENGTH) return false;
  const lower = text.toLowerCase();
  if (PLACEHOLDER_SNIPPETS.some((s) => lower.includes(s))) return true;
  // Short text ending with "..." / "…" is almost certainly a loading indicator.
  const trimmed = text.trim();
  if (text.length < 50 && (trimmed.endsWith("...") || trimmed.endsWith("…"))) return true;
  return false;
}

function isErrorMessage(text: string): boolean {
  if (text.length > NOTICE_MAX_LENGTH) return false;
  const lower = text.toLowerCase();
  return ERROR_SNIPPETS.some((s) => lower.includes(s));
}

function isRateLimitText(text: string): boolean {
  if (text.length > NOTICE_MAX_LENGTH) return false;
  const lower = text.toLowerCase();
  return RATE_LIMIT_MESSAGES.some((s) => lower.includes(s));
}

export interface AskOptions {
  /** The question text — used to skip echo lines that NotebookLM mirrors back. */
  question?: string;
  /** Hard ceiling on the wait. Default 600 000 ms (10 min) — overridable per call. */
  timeoutMs?: number;
  /** Poll cadence. Default 750 ms. Lower values increase load without much benefit. */
  pollIntervalMs?: number;
  /** Texts known *before* the question was submitted. Used to skip prior answers. */
  ignoreTexts?: string[];
  /** How many consecutive identical polls count as "answer settled". Default 3. */
  stablePolls?: number;
  /**
   * Answer-container count *before* the question was submitted (see
   * `countAnswerContainers`). When set, no candidate is considered — even if
   * its text passes the `ignoreTexts`/echo filters — until the live
   * container count exceeds this value. Prevents locking onto a
   * pre-existing turn that `ignoreTexts` failed to capture.
   */
  minAnswerCount?: number;
}

/**
 * Snapshot every visible assistant answer text *before* a new question is
 * submitted. Pass the result into `waitForStableAnswer({ ignoreTexts })` so
 * the new turn isn't confused with prior turns in the same session.
 */
export async function snapshotPriorAnswers(page: Page): Promise<string[]> {
  return readAnswerTexts(page)
    .then((texts) => texts.map((t) => t.trim()).filter(Boolean))
    .catch(() => []);
}

/**
 * Visible text of every answer turn, in DOM order, without Gemini's
 * reasoning block ("Thoughts") and with citation buttons rewritten as `[N]`
 * — the marker format `citations.ts` substitutes.
 *
 * Walks the live DOM read-only instead of reading `innerText`: the answer
 * viewer skips rendering off-screen content, so `innerText` of a modified
 * clone comes back empty. Line breaks follow each element's computed
 * `display`, which is what `innerText` does too. The walk is iterative —
 * no named inner functions, which some TS loaders wrap in helpers that do
 * not exist in the page.
 */
export async function readAnswerTexts(page: Page): Promise<string[]> {
  return page.locator(Selectors.chat.answerText).evaluateAll(
    (els, sel) =>
      els.map((root) => {
        const out: string[] = [];
        const stack: Array<Node | "\n"> = [root];
        while (stack.length > 0) {
          const item = stack.pop()!;
          if (item === "\n") {
            out.push("\n");
            continue;
          }
          if (item.nodeType === Node.TEXT_NODE) {
            out.push((item.textContent || "").replace(/\s+/g, " "));
            continue;
          }
          if (item.nodeType !== Node.ELEMENT_NODE) continue;
          const el = item as HTMLElement;
          if (el !== root && el.matches(sel.thinking)) continue;
          if (el.matches(sel.citation)) {
            const num = (el.textContent || "").match(/\d+/)?.[0];
            if (num) out.push(` [${num}]`);
            continue;
          }
          if (el.tagName === "BR") {
            out.push("\n");
            continue;
          }
          const display = getComputedStyle(el).display;
          if (display === "none") continue;
          const isBlock = !display.startsWith("inline") && display !== "contents";
          if (isBlock) {
            out.push("\n");
            stack.push("\n");
          }
          for (let i = el.childNodes.length - 1; i >= 0; i--) stack.push(el.childNodes[i]);
        }
        return out
          .join("")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .join("\n");
      }),
    { thinking: Selectors.chat.thinkingBlock, citation: Selectors.citations.button.join(", ") }
  );
}

/**
 * Count answer-turn containers currently in the DOM. Used as a structural
 * guard (issue: stale-answer lock-on) so `waitForStableAnswer` never accepts
 * a turn that existed *before* the question was submitted, even if the
 * text-based `ignoreTexts` snapshot missed it (e.g. chat history hadn't
 * finished rendering yet when the snapshot ran).
 */
export async function countAnswerContainers(page: Page): Promise<number> {
  return page
    .locator(Selectors.chat.answerContainer)
    .count()
    .catch(() => 0);
}

/**
 * Wait for the *latest* answer text to appear and stabilise.
 *
 * Returns the sanitised final text, or `null` on timeout. The function never
 * throws on UI hiccups — failure surfaces as `null` so the caller can decide
 * how to recover (retry vs. report error to the user).
 */
export async function waitForStableAnswer(
  page: Page,
  options: AskOptions = {}
): Promise<string | null> {
  const {
    question = "",
    timeoutMs = 600_000,
    pollIntervalMs = 750,
    ignoreTexts = [],
    stablePolls = 3,
    minAnswerCount,
  } = options;

  const deadline = Date.now() + timeoutMs;
  const echoLower = sanitizeAnswer(question).toLowerCase();
  // Candidates are sanitised before comparison (see readNewAnswer), so the
  // prior-answer snapshot must be normalised the same way — otherwise a prior
  // turn with a leaked icon label (a lone "more_vert" line) never matches
  // and is mistaken for the new answer.
  //
  // Counted as a multiset, not a set: asking the same question twice yields
  // an identical answer, and that second occurrence is the new turn.
  const priorCounts = new Map<string, number>();
  for (const t of ignoreTexts.map((t) => sanitizeAnswer(t)).filter(Boolean)) {
    priorCounts.set(t, (priorCounts.get(t) ?? 0) + 1);
  }
  // Hard ceiling on poll iterations defends against pathological
  // pollIntervalMs values combined with zombie-page sleep returns (issue #16).
  const maxPolls = Math.max(8, Math.ceil(timeoutMs / Math.max(50, pollIntervalMs)) + 4);

  let lastSeen: string | null = null;
  let stableStreak = 0;
  let pollCount = 0;

  while (Date.now() < deadline && pollCount < maxPolls) {
    pollCount++;

    // Every 10th poll we make sure the renderer still answers — bounded so a
    // wedged tab can't keep us spinning until the deadline (issue #16).
    if (pollCount % 10 === 0 && !(await pageIsAlive(page))) {
      throw new Error("Browser page unresponsive: health check timed out");
    }

    // Structural guard: don't even look at candidate text until a genuinely
    // new answer container has appeared. Without this, a pre-existing turn
    // that `ignoreTexts` failed to capture (snapshot ran before the chat
    // history finished rendering) reads as "stable" on the very first polls
    // and gets returned as if it were the fresh answer.
    if (minAnswerCount !== undefined) {
      const currentCount = await countAnswerContainers(page);
      if (currentCount <= minAnswerCount) {
        await safeSleep(page, pollIntervalMs);
        continue;
      }
    }

    // Pick the candidate by CONTENT DIFF against what existed before the
    // question was submitted, not by DOM position (`:last-child`/`.last()`).
    // Positional lookup silently breaks if NotebookLM ever prepends new
    // turns instead of appending them (or renders a pinned/auto-generated
    // note as a `.to-user-container`) — in that layout the "last" element
    // never changes no matter how many real turns get added, so every call
    // returns the same stale text forever. Diffing the full text set against
    // `ignoreTexts` is layout-agnostic: whatever text appears that wasn't
    // there before IS the new turn, regardless of where it sits in the DOM.
    let candidate: string | null = null;
    try {
      candidate = await readNewAnswer(page, priorCounts, echoLower);
    } catch (err) {
      if (isRecoverable(err)) throw err;
      // Non-fatal extraction blip — try again next tick.
    }

    if (candidate) {
      // Loading placeholders ("Parsing the data…", "Thinking…", …) are
      // stable while Gemini is still working — the old code locked on to
      // them and returned them as the final answer. Filter them out.
      if (isPlaceholder(candidate)) {
        stableStreak = 0;
        lastSeen = null;
        await safeSleep(page, Math.min(pollIntervalMs, 400));
        continue;
      }

      // Hard errors and rate-limit notices never grow, so they settle after
      // two identical polls instead of `stablePolls`. They are not returned
      // on first sight: an early streaming chunk of a real answer can quote
      // the same phrase ("…logs 'an error occurred' and…") and would be
      // returned truncated.
      const isNotice = isErrorMessage(candidate) || isRateLimitText(candidate);

      if (candidate === lastSeen) {
        stableStreak++;
        if (stableStreak >= (isNotice ? Math.min(2, stablePolls) : stablePolls)) {
          return candidate;
        }
      } else {
        lastSeen = candidate;
        stableStreak = 1;
      }
    }

    await safeSleep(page, pollIntervalMs);
  }

  return null;
}

/**
 * Read every visible answer text and return whichever one is genuinely new:
 * each prior text is consumed once per occurrence in `priorCounts`, so only
 * occurrences beyond the snapshot count as new — including a repeat of an
 * earlier answer. Echoes of the question are skipped. When more than one
 * qualifies, the last one in DOM order wins — this only happens if multiple
 * turns landed between polls, so "last" is still a reasonable tie-breaker
 * even though it's no longer load-bearing for the common case (see
 * `waitForStableAnswer` for why position alone isn't trusted anymore).
 */
async function readNewAnswer(
  page: Page,
  priorCounts: ReadonlyMap<string, number>,
  echoLower: string
): Promise<string | null> {
  let allTexts: string[];
  try {
    allTexts = (await readAnswerTexts(page)).map((t) => sanitizeAnswer(t)).filter(Boolean);
  } catch {
    return null;
  }

  const remaining = new Map(priorCounts);
  const fresh: string[] = [];
  for (const t of allTexts) {
    if (t.toLowerCase() === echoLower) continue;
    const left = remaining.get(t) ?? 0;
    if (left > 0) {
      remaining.set(t, left - 1);
      continue;
    }
    fresh.push(t);
  }

  return fresh.length > 0 ? fresh[fresh.length - 1] : null;
}

/**
 * Strip Material-icon labels (`more_vert`, `more_horiz`, …) and orphaned
 * citation markers that NotebookLM occasionally leaks into `innerText`.
 * Only isolated lines are removed — never inline content — so legitimate
 * answer prose with the same words ("more horizontal") is not touched.
 */
export function sanitizeAnswer(text: string): string {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim());

  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    if (Selectors.uiControlLabels.has(line)) continue;

    // Drop lone digits or punctuation flanking a UI-control label
    // (typical citation-marker leak: ["1", "more_vert"]).
    const next = lines[i + 1] ?? "";
    const prev = lines[i - 1] ?? "";
    const nextIsControl = Selectors.uiControlLabels.has(next);
    const prevIsControl = Selectors.uiControlLabels.has(prev);
    if (/^\d+$/.test(line) && nextIsControl) continue;
    if (/^[.,;:!?]+$/.test(line) && (nextIsControl || prevIsControl)) continue;

    kept.push(line);
  }

  return kept
    .join("\n")
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .trim();
}
