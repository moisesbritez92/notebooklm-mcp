/**
 * Unit tests for the answer-extraction logic in src/notebooklm/chat.ts.
 *
 * No browser is launched: `FakePage` implements the handful of Page methods
 * the module touches. The simulated DOM advances one "frame" every time the
 * code under test sleeps (`waitForTimeout`), so each test describes what
 * NotebookLM shows poll by poll, deterministically.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "patchright";
import {
  countAnswerContainers,
  sanitizeAnswer,
  snapshotPriorAnswers,
  waitForStableAnswer,
} from "../src/notebooklm/chat.js";
import { Selectors } from "../src/notebooklm/selectors.js";

/** What the chat panel shows at one point in time. */
interface Frame {
  /** innerText of each answer (`Selectors.chat.answerText`), in DOM order. */
  texts: string[];
  /** Number of answer containers; defaults to `texts.length`. */
  containers?: number;
}

class FakePage {
  tick = 0;
  constructor(private frames: Frame[]) {}

  private get frame(): Frame {
    return this.frames[Math.min(this.tick, this.frames.length - 1)];
  }

  locator(selector: string) {
    return {
      // readAnswerTexts runs its extractor in the page; here the frame's
      // texts stand in for its output.
      evaluateAll: async () => {
        assert.equal(selector, Selectors.chat.answerText);
        return [...this.frame.texts];
      },
      count: async () => {
        assert.equal(selector, Selectors.chat.answerContainer);
        return this.frame.containers ?? this.frame.texts.length;
      },
    };
  }

  async waitForTimeout(ms: number): Promise<void> {
    await new Promise((r) => setTimeout(r, ms));
    this.tick++;
  }

  isClosed(): boolean {
    return false;
  }

  async evaluate<T>(fn: () => T): Promise<T> {
    return fn();
  }

  asPage(): Page {
    return this as unknown as Page;
  }
}

const FAST = { pollIntervalMs: 2, timeoutMs: 2_000 };
const LONG_ANSWER =
  "Retry logic in n8n is configured per node under Settings → Retry On Fail, " +
  "with a maximum number of tries and a wait time between attempts.";

/** Run the full ask flow the way BrowserSession does: snapshot, then wait. */
async function ask(frames: Frame[], opts: Parameters<typeof waitForStableAnswer>[1] = {}) {
  const page = new FakePage(frames);
  const ignoreTexts = await snapshotPriorAnswers(page.asPage());
  const minAnswerCount = await countAnswerContainers(page.asPage());
  return waitForStableAnswer(page.asPage(), { ...FAST, ignoreTexts, minAnswerCount, ...opts });
}

test("returns the answer once streaming text stops changing", async () => {
  const answer = await ask([
    { texts: [] },
    { texts: ["Retry logic"] },
    { texts: ["Retry logic in n8n is configured"] },
    { texts: [LONG_ANSWER] },
  ]);
  assert.equal(answer, LONG_ANSWER);
});

test("never returns an answer that existed before the question", async () => {
  const prior = "An older answer from earlier in this session, long enough to look real.";
  const waiting = Array.from({ length: 6 }, () => ({ texts: [prior] }));
  const answer = await ask([...waiting, { texts: [prior, LONG_ANSWER] }]);
  assert.equal(answer, LONG_ANSWER);
});

test("ignores prior answers whose raw text contains UI-icon leaks", async () => {
  // The snapshot stores raw innerText; the poller sanitises before comparing.
  // Both sides must be normalised the same way or the old turn looks new.
  const old = "An older answer that cites a source\n1\nmore_vert\nand keeps going for a while.";
  const waiting = Array.from({ length: 6 }, () => ({ texts: [old] }));
  const frames = [...waiting, { texts: [old, LONG_ANSWER] }];
  const answer = await waitForStableAnswer(new FakePage(frames).asPage(), {
    ...FAST,
    ignoreTexts: [old],
  });
  assert.equal(answer, LONG_ANSWER);
});

test("returns a new answer whose text is identical to a prior answer", async () => {
  // Same question asked twice in one session → same answer text. The new
  // turn must still be detected (it is a second occurrence of the text).
  const waiting = Array.from({ length: 4 }, () => ({ texts: [LONG_ANSWER] }));
  const answer = await ask([...waiting, { texts: [LONG_ANSWER, LONG_ANSWER] }], { timeoutMs: 500 });
  assert.equal(answer, LONG_ANSWER);
});

test("does not accept candidates until a new container appears (minAnswerCount)", async () => {
  // The snapshot missed the old turn (history still rendering), so only the
  // container count protects against returning it.
  const page = new FakePage([
    { texts: ["Old answer that rendered late, after the snapshot was taken."], containers: 1 },
    { texts: ["Old answer that rendered late, after the snapshot was taken."], containers: 1 },
    {
      texts: ["Old answer that rendered late, after the snapshot was taken.", LONG_ANSWER],
      containers: 2,
    },
  ]);
  const answer = await waitForStableAnswer(page.asPage(), {
    ...FAST,
    ignoreTexts: [],
    minAnswerCount: 1,
  });
  assert.equal(answer, LONG_ANSWER);
});

test("skips the echoed question", async () => {
  const question = "How does retry logic work?";
  const answer = await ask(
    [{ texts: [] }, { texts: [question] }, { texts: [question, LONG_ANSWER] }],
    {
      question,
    }
  );
  assert.equal(answer, LONG_ANSWER);
});

test("waits through loading placeholders", async () => {
  const answer = await ask([
    { texts: [] },
    { texts: ["Thinking..."] },
    { texts: ["Thinking..."] },
    { texts: ["Thinking..."] },
    { texts: ["Thinking..."] },
    { texts: [LONG_ANSWER] },
  ]);
  assert.equal(answer, LONG_ANSWER);
});

test("a real answer that merely mentions a placeholder word is returned", async () => {
  const text =
    "Lazy loading defers fetching images until they are needed. Searching the sources, " +
    "the docs recommend thinking about the viewport first and cargando recursos bajo demanda.";
  const answer = await ask([{ texts: [] }, { texts: [text] }]);
  assert.equal(answer, text);
});

test("returns NotebookLM error messages quickly", async () => {
  const page = new FakePage([
    { texts: [] },
    { texts: ["The system could not respond. Try again later."] },
  ]);
  const answer = await waitForStableAnswer(page.asPage(), { ...FAST, minAnswerCount: 0 });
  assert.equal(answer, "The system could not respond. Try again later.");
  assert.ok(page.tick <= 3, "error notices settle after two identical polls, not stablePolls");
});

test("a long answer quoting an error phrase still waits for stability", async () => {
  const partial = "When a request fails, n8n logs 'an error occurred' and the node";
  const full =
    partial +
    " retries according to its Retry On Fail settings, waiting between attempts as configured.";
  const answer = await ask([
    { texts: [] },
    { texts: [partial + " retries according to"] },
    { texts: [full] },
  ]);
  assert.equal(answer, full);
});

test("returns rate-limit messages", async () => {
  const answer = await ask([
    { texts: [] },
    { texts: ["You have reached your daily limit reached for chats."] },
  ]);
  assert.match(answer ?? "", /daily limit reached/);
});

test("returns null on timeout when nothing new appears", async () => {
  const answer = await ask(
    [{ texts: ["Only an old answer is on the page, nothing new ever shows."] }],
    {
      timeoutMs: 100,
    }
  );
  assert.equal(answer, null);
});

test("returns null on timeout when only a placeholder ever shows", async () => {
  const answer = await ask([{ texts: [] }, { texts: ["Generating answer..."] }], {
    timeoutMs: 100,
  });
  assert.equal(answer, null);
});

test("sanitizeAnswer strips icon labels and leaked citation markers", () => {
  assert.equal(
    sanitizeAnswer("First point\n1\nmore_vert\nSecond point"),
    "First point\nSecond point"
  );
  assert.equal(sanitizeAnswer("Done\nthumb_up\nthumb_down\ncontent_copy"), "Done");
  assert.equal(sanitizeAnswer("Value is 5 .\r\n"), "Value is 5.");
});

test("sanitizeAnswer keeps inline words that look like icon names", () => {
  assert.equal(
    sanitizeAnswer("Use more_vert to open the menu."),
    "Use more_vert to open the menu."
  );
});
