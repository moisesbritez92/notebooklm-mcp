/**
 * Audio Overview operations behind the `generate_audio`, `get_audio_status`
 * and `download_audio` tools. Thin wrappers over the generic Studio module
 * (`studio.ts`), kept so existing callers of the audio tools keep working.
 *
 * Semantics kept from v2.0:
 *   - `generateAudioOverview` is idempotent: when the notebook already has an
 *     Audio Overview (ready or generating) it reports that and generates
 *     nothing. Use `generate_studio_output` to create additional ones.
 *   - It returns right after the generation starts unless
 *     `waitForCompletion` is set.
 */

import type { Page } from "patchright";
import { isRecoverable } from "../browser/watchdog.js";
import { log } from "../utils/logger.js";
import {
  generateStudioOutput,
  getStudioOutput,
  listStudioOutputs,
  waitForStudioOutput,
  type StudioOutput,
} from "./studio.js";

export type AudioStatus = "ready" | "in_progress" | "not_started";

export interface GenerateAudioOptions {
  /** Focus prompt typed into the customisation dialog. */
  customPrompt?: string;
  /** deep_dive (default), brief, critique or debate. */
  format?: string;
  /** Block until the audio is ready. Default false. */
  waitForCompletion?: boolean;
  /** How long to wait when `waitForCompletion` is set. Default 15 min. */
  timeoutMs?: number;
}

export interface AudioGenerationResult {
  status: AudioStatus | "started" | "error";
  /** True when an Audio Overview already existed before this call. */
  alreadyExisted?: boolean;
  /** Studio output id of the audio (usable with get_studio_output). */
  artifactId?: string;
  title?: string;
  message?: string;
}

function describe(audio: StudioOutput): Pick<AudioGenerationResult, "artifactId" | "title"> {
  return { artifactId: audio.id, title: audio.title };
}

function pickAudio(outputs: StudioOutput[]): StudioOutput | undefined {
  const audios = outputs.filter((o) => o.type === "audio");
  return audios.find((o) => o.status === "ready") ?? audios[0];
}

export async function generateAudioOverview(
  page: Page,
  options: GenerateAudioOptions = {}
): Promise<AudioGenerationResult> {
  const { waitForCompletion = false, timeoutMs = 900_000 } = options;
  try {
    const existing = pickAudio(await listStudioOutputs(page));
    if (existing?.status === "ready") {
      log.info("  ✅ Audio Overview already exists, nothing generated");
      return { status: "ready", alreadyExisted: true, ...describe(existing) };
    }
    if (existing) {
      if (waitForCompletion) {
        const done = await waitForStudioOutput(page, existing.id, timeoutMs);
        return { status: "ready", alreadyExisted: true, ...describe(done) };
      }
      return {
        status: "in_progress",
        ...describe(existing),
        message:
          "An Audio Overview is already being generated. Poll `get_audio_status` " +
          "every ~30 s; it usually takes 2–10 minutes.",
      };
    }

    const { output } = await generateStudioOutput(page, {
      type: "audio",
      format: options.format,
      instructions: options.customPrompt,
    });
    if (waitForCompletion) {
      const done = await waitForStudioOutput(page, output.id, timeoutMs);
      return { status: "ready", ...describe(done) };
    }
    return {
      status: "started",
      ...describe(output),
      message:
        "Audio Overview generation started. It typically takes 2–10 minutes. " +
        "Poll `get_audio_status`, then call `download_audio`.",
    };
  } catch (err) {
    if (isRecoverable(err)) throw err;
    log.warning(`  ⚠️  Audio generation failed: ${err}`);
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

/** Non-blocking status probe used by the `get_audio_status` tool. */
export async function getAudioStatusOnPage(page: Page): Promise<AudioGenerationResult> {
  try {
    const audio = pickAudio(await listStudioOutputs(page));
    if (!audio) {
      return { status: "not_started", message: "No Audio Overview exists yet for this notebook." };
    }
    if (audio.status === "ready") return { status: "ready", ...describe(audio) };
    return {
      status: "in_progress",
      ...describe(audio),
      message: "Audio Overview is still being generated.",
    };
  } catch (err) {
    if (isRecoverable(err)) throw err;
    return { status: "error", message: err instanceof Error ? err.message : String(err) };
  }
}

export interface DownloadAudioResult {
  success: boolean;
  filePath?: string;
  bytes?: number;
  message?: string;
}

/** Save the most recent ready Audio Overview (`.m4a`) into `destinationDir`. */
export async function downloadAudioOverview(
  page: Page,
  destinationDir: string
): Promise<DownloadAudioResult> {
  try {
    const result = await getStudioOutput(page, { type: "audio", destinationDir });
    if (result.status !== "ready" || !result.filePath) {
      return {
        success: false,
        message:
          "The Audio Overview is still being generated. Wait for `get_audio_status` " +
          "to report `ready`.",
      };
    }
    return { success: true, filePath: result.filePath, bytes: result.bytes };
  } catch (err) {
    if (isRecoverable(err)) throw err;
    log.warning(`  ⚠️  Audio download failed: ${err}`);
    return { success: false, message: err instanceof Error ? err.message : String(err) };
  }
}
