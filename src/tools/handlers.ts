/**
 * MCP Tool Handlers
 *
 * Implements the logic for all MCP tools.
 */

import type { SessionManager } from "../session/session-manager.js";
import type { AuthManager } from "../auth/auth-manager.js";
import type { NotebookLibrary } from "../library/notebook-library.js";
import type {
  AddNotebookInput,
  LibraryStats,
  NotebookEntry,
  UpdateNotebookInput,
} from "../library/types.js";
import {
  createNotebook,
  listAccountNotebooks,
  notebookIdFromUrl,
  type AccountNotebook,
} from "../notebooklm/notebooks.js";
import type { AddSourceResult, RemoveSourceResult, SourceEntry } from "../notebooklm/sources.js";
import type { Page } from "patchright";
import type { AudioGenerationResult, DownloadAudioResult } from "../notebooklm/audio.js";
import {
  deleteStudioOutput,
  generateStudioOutput,
  getStudioOutput,
  listStudioOutputs,
  STUDIO_OUTPUT_TYPES,
  type DeleteStudioResult,
  type StudioOutput,
  type StudioOutputContent,
  type StudioOutputType,
} from "../notebooklm/studio.js";
import { CONFIG, applyBrowserOptions, type BrowserOptions } from "../config.js";
import { log } from "../utils/logger.js";
import type { AskQuestionResult, ToolResult, ProgressCallback } from "../types.js";
import { RateLimitError } from "../errors.js";
import { CleanupManager } from "../utils/cleanup-manager.js";
import { applyAiMarker, PROVENANCE } from "../utils/disclaimer.js";

/**
 * Follow-up reminder appended to ask_question answers when explicitly enabled.
 * Off by default in v2 (issue #28) — the imperative phrasing reads like
 * adversarial prompt injection to safety-trained host agents and creates
 * noisy false positives. Opt back in via `NOTEBOOKLM_FOLLOW_UP_REMINDER=true`.
 */
const FOLLOW_UP_REMINDER =
  "\n\nIs that all you need to know? You can always ask another question using the same session ID. Before you reply to the user, review their original request and this answer; if anything is still unclear or missing, ask another question first.";

function followUpReminderEnabled(): boolean {
  const raw = process.env.NOTEBOOKLM_FOLLOW_UP_REMINDER;
  if (raw === undefined) return false;
  const lower = raw.trim().toLowerCase();
  return lower === "true" || lower === "1" || lower === "yes";
}

/**
 * MCP Tool Handlers
 */
export class ToolHandlers {
  private sessionManager: SessionManager;
  private authManager: AuthManager;
  private library: NotebookLibrary;

  constructor(sessionManager: SessionManager, authManager: AuthManager, library: NotebookLibrary) {
    this.sessionManager = sessionManager;
    this.authManager = authManager;
    this.library = library;
  }

  /**
   * Handle ask_question tool
   */
  async handleAskQuestion(
    args: {
      question: string;
      session_id?: string;
      notebook_id?: string;
      notebook_url?: string;
      show_browser?: boolean;
      browser_options?: BrowserOptions;
      source_format?: "none" | "inline" | "footnotes" | "json";
    },
    sendProgress?: ProgressCallback
  ): Promise<ToolResult<AskQuestionResult>> {
    const {
      question,
      session_id,
      notebook_id,
      notebook_url,
      show_browser,
      browser_options,
      source_format = "none",
    } = args;

    log.info(`🔧 [TOOL] ask_question called`);
    log.info(`  Question: "${question.substring(0, 100)}"...`);
    if (session_id) {
      log.info(`  Session ID: ${session_id}`);
    }
    if (notebook_id) {
      log.info(`  Notebook ID: ${notebook_id}`);
    }
    if (notebook_url) {
      log.info(`  Notebook URL: ${notebook_url}`);
    }

    try {
      // Resolve notebook URL
      let resolvedNotebookUrl = notebook_url;

      if (!resolvedNotebookUrl && notebook_id) {
        const notebook = this.library.incrementUseCount(notebook_id);
        if (!notebook) {
          throw new Error(`Notebook not found in library: ${notebook_id}`);
        }

        resolvedNotebookUrl = notebook.url;
        log.info(`  Resolved notebook: ${notebook.name}`);
      } else if (!resolvedNotebookUrl && session_id && this.sessionManager.getSession(session_id)) {
        // Follow-up on a live session: stay on that session's notebook.
        resolvedNotebookUrl = this.sessionManager.getSession(session_id)!.notebookUrl;
      } else if (!resolvedNotebookUrl) {
        const active = this.library.getActiveNotebook();
        if (active) {
          const notebook = this.library.incrementUseCount(active.id);
          if (!notebook) {
            throw new Error(`Active notebook not found: ${active.id}`);
          }
          resolvedNotebookUrl = notebook.url;
          log.info(`  Using active notebook: ${notebook.name}`);
        }
      }

      // Progress: Getting or creating session
      await sendProgress?.("Getting or creating browser session...", 1, 5);

      // Apply browser options temporarily
      const originalConfig = { ...CONFIG };
      const effectiveConfig = applyBrowserOptions(browser_options, show_browser);
      Object.assign(CONFIG, effectiveConfig);

      // Calculate overrideHeadless parameter for session manager
      // show_browser takes precedence over browser_options.headless
      let overrideHeadless: boolean | undefined = undefined;
      if (show_browser !== undefined) {
        overrideHeadless = show_browser;
      } else if (browser_options?.show !== undefined) {
        overrideHeadless = browser_options.show;
      } else if (browser_options?.headless !== undefined) {
        overrideHeadless = !browser_options.headless;
      }

      try {
        // Get or create session (with headless override to handle mode changes)
        const session = await this.sessionManager.getOrCreateSession(
          session_id,
          resolvedNotebookUrl,
          overrideHeadless
        );

        // Progress: Asking question
        await sendProgress?.("Asking question to NotebookLM...", 2, 5);

        // Ask the question (pass progress callback)
        const rawAnswer = await session.ask(question, sendProgress);

        // Extract citations from the same page session before any other call
        // disturbs the source panel (issue #20).
        const citationResult = await session.extractCitations(rawAnswer, source_format);
        const baseAnswer = citationResult.formattedAnswer;

        const trimmed = baseAnswer.trimEnd();
        const withReminder = followUpReminderEnabled()
          ? `${trimmed}${FOLLOW_UP_REMINDER}`
          : trimmed;
        const answer = applyAiMarker(withReminder);

        // Get session info
        const sessionInfo = session.getInfo();

        const result: AskQuestionResult = {
          status: "success",
          question,
          answer,
          session_id: session.sessionId,
          notebook_url: session.notebookUrl,
          session_info: {
            age_seconds: sessionInfo.age_seconds,
            message_count: sessionInfo.message_count,
            last_activity: sessionInfo.last_activity,
          },
          _provenance: PROVENANCE,
          source_format,
          ...(citationResult.citations.length > 0 && { sources: citationResult.citations }),
        };

        // Progress: Complete
        await sendProgress?.("Question answered successfully!", 5, 5);

        log.success(`✅ [TOOL] ask_question completed successfully`);
        return {
          success: true,
          data: result,
        };
      } finally {
        // Restore original CONFIG
        Object.assign(CONFIG, originalConfig);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      // Special handling for rate limit errors
      if (error instanceof RateLimitError || errorMessage.toLowerCase().includes("rate limit")) {
        log.error(`🚫 [TOOL] Rate limit detected`);
        return {
          success: false,
          error:
            "NotebookLM rate limit reached (50 queries/day for free accounts).\n\n" +
            "You can:\n" +
            "1. Use the 're_auth' tool to login with a different Google account\n" +
            "2. Wait until tomorrow for the quota to reset\n" +
            "3. Upgrade to Google AI Pro/Ultra for 5x higher limits\n\n" +
            `Original error: ${errorMessage}`,
        };
      }

      log.error(`❌ [TOOL] ask_question failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle list_sessions tool
   */
  async handleListSessions(): Promise<
    ToolResult<{
      active_sessions: number;
      max_sessions: number;
      session_timeout: number;
      oldest_session_seconds: number;
      total_messages: number;
      sessions: Array<{
        id: string;
        created_at: number;
        last_activity: number;
        age_seconds: number;
        inactive_seconds: number;
        message_count: number;
        notebook_url: string;
      }>;
    }>
  > {
    log.info(`🔧 [TOOL] list_sessions called`);

    try {
      const stats = this.sessionManager.getStats();
      const sessions = this.sessionManager.getAllSessionsInfo();

      const result = {
        active_sessions: stats.active_sessions,
        max_sessions: stats.max_sessions,
        session_timeout: stats.session_timeout,
        oldest_session_seconds: stats.oldest_session_seconds,
        total_messages: stats.total_messages,
        sessions: sessions.map((info) => ({
          id: info.id,
          created_at: info.created_at,
          last_activity: info.last_activity,
          age_seconds: info.age_seconds,
          inactive_seconds: info.inactive_seconds,
          message_count: info.message_count,
          notebook_url: info.notebook_url,
        })),
      };

      log.success(`✅ [TOOL] list_sessions completed (${result.active_sessions} sessions)`);
      return {
        success: true,
        data: result,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] list_sessions failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle close_session tool
   */
  async handleCloseSession(args: {
    session_id: string;
  }): Promise<ToolResult<{ status: string; message: string; session_id: string }>> {
    const { session_id } = args;

    log.info(`🔧 [TOOL] close_session called`);
    log.info(`  Session ID: ${session_id}`);

    try {
      const closed = await this.sessionManager.closeSession(session_id);

      if (closed) {
        log.success(`✅ [TOOL] close_session completed`);
        return {
          success: true,
          data: {
            status: "success",
            message: `Session ${session_id} closed successfully`,
            session_id,
          },
        };
      } else {
        log.warning(`⚠️  [TOOL] Session ${session_id} not found`);
        return {
          success: false,
          error: `Session ${session_id} not found`,
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] close_session failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle reset_session tool
   */
  async handleResetSession(args: {
    session_id: string;
  }): Promise<ToolResult<{ status: string; message: string; session_id: string }>> {
    const { session_id } = args;

    log.info(`🔧 [TOOL] reset_session called`);
    log.info(`  Session ID: ${session_id}`);

    try {
      const session = this.sessionManager.getSession(session_id);

      if (!session) {
        log.warning(`⚠️  [TOOL] Session ${session_id} not found`);
        return {
          success: false,
          error: `Session ${session_id} not found`,
        };
      }

      await session.reset();

      log.success(`✅ [TOOL] reset_session completed`);
      return {
        success: true,
        data: {
          status: "success",
          message: `Session ${session_id} reset successfully`,
          session_id,
        },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] reset_session failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle get_health tool
   */
  async handleGetHealth(): Promise<
    ToolResult<{
      status: string;
      authenticated: boolean;
      notebook_url: string;
      active_notebook_id: string | null;
      active_notebook_name: string | null;
      total_notebooks: number;
      active_sessions: number;
      max_sessions: number;
      session_timeout: number;
      total_messages: number;
      headless: boolean;
      auto_login_enabled: boolean;
      stealth_enabled: boolean;
      troubleshooting_tip?: string;
    }>
  > {
    log.info(`🔧 [TOOL] get_health called`);

    try {
      // Check authentication status
      const statePath = await this.authManager.getValidStatePath();
      const authenticated = statePath !== null;

      // Get session stats
      const stats = this.sessionManager.getStats();

      // Resolve current notebook from the library — `CONFIG.notebookUrl` is a
      // legacy field (v1) that's no longer set in v2's library-driven flow.
      const active = this.library.getActiveNotebook();
      const notebookUrl = active?.url || CONFIG.notebookUrl || "not configured";

      const result = {
        status: "ok",
        authenticated,
        notebook_url: notebookUrl,
        active_notebook_id: active?.id ?? null,
        active_notebook_name: active?.name ?? null,
        total_notebooks: this.library.getStats().total_notebooks,
        active_sessions: stats.active_sessions,
        max_sessions: stats.max_sessions,
        session_timeout: stats.session_timeout,
        total_messages: stats.total_messages,
        headless: CONFIG.headless,
        auto_login_enabled: CONFIG.autoLoginEnabled,
        stealth_enabled: CONFIG.stealthEnabled,
        // Add troubleshooting tip if not authenticated
        ...(!authenticated && {
          troubleshooting_tip:
            "For fresh start with clean browser session: Close all Chrome instances → " +
            "cleanup_data(confirm=true, preserve_library=true) → setup_auth",
        }),
      };

      log.success(`✅ [TOOL] get_health completed`);
      return {
        success: true,
        data: result,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] get_health failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle setup_auth tool
   *
   * Opens a browser window for manual login with live progress updates.
   * The operation waits synchronously for login completion (up to 10 minutes).
   */
  async handleSetupAuth(
    args: {
      show_browser?: boolean;
      browser_options?: BrowserOptions;
    },
    sendProgress?: ProgressCallback
  ): Promise<
    ToolResult<{
      status: string;
      message: string;
      authenticated: boolean;
      duration_seconds?: number;
    }>
  > {
    const { show_browser, browser_options } = args;

    // CRITICAL: Send immediate progress to reset timeout from the very start
    await sendProgress?.("Initializing authentication setup...", 0, 10);

    log.info(`🔧 [TOOL] setup_auth called`);
    if (show_browser !== undefined) {
      log.info(`  Show browser: ${show_browser}`);
    }

    const startTime = Date.now();

    // Apply browser options temporarily
    const originalConfig = { ...CONFIG };
    const effectiveConfig = applyBrowserOptions(browser_options, show_browser);
    Object.assign(CONFIG, effectiveConfig);

    try {
      // Progress: Starting
      await sendProgress?.("Preparing authentication browser...", 1, 10);

      log.info(`  🌐 Opening browser for interactive login...`);

      // Progress: Opening browser
      await sendProgress?.("Opening browser window...", 2, 10);

      // Perform setup with progress updates (uses CONFIG internally)
      const success = await this.authManager.performSetup(sendProgress);

      const durationSeconds = (Date.now() - startTime) / 1000;

      if (success) {
        // Progress: Complete
        await sendProgress?.("Authentication saved successfully!", 10, 10);

        log.success(`✅ [TOOL] setup_auth completed (${durationSeconds.toFixed(1)}s)`);
        return {
          success: true,
          data: {
            status: "authenticated",
            message: "Successfully authenticated and saved browser state",
            authenticated: true,
            duration_seconds: durationSeconds,
          },
        };
      } else {
        log.error(`❌ [TOOL] setup_auth failed (${durationSeconds.toFixed(1)}s)`);
        return {
          success: false,
          error: "Authentication failed or was cancelled",
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const durationSeconds = (Date.now() - startTime) / 1000;
      log.error(`❌ [TOOL] setup_auth failed: ${errorMessage} (${durationSeconds.toFixed(1)}s)`);
      return {
        success: false,
        error: errorMessage,
      };
    } finally {
      // Restore original CONFIG
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Handle re_auth tool
   *
   * Performs a complete re-authentication:
   * 1. Closes all active browser sessions
   * 2. Deletes all saved authentication data (cookies, Chrome profile)
   * 3. Opens browser for fresh Google login
   *
   * Use for switching Google accounts or recovering from rate limits.
   */
  async handleReAuth(
    args: {
      show_browser?: boolean;
      browser_options?: BrowserOptions;
    },
    sendProgress?: ProgressCallback
  ): Promise<
    ToolResult<{
      status: string;
      message: string;
      authenticated: boolean;
      duration_seconds?: number;
    }>
  > {
    const { show_browser, browser_options } = args;

    await sendProgress?.("Preparing re-authentication...", 0, 12);
    log.info(`🔧 [TOOL] re_auth called`);
    if (show_browser !== undefined) {
      log.info(`  Show browser: ${show_browser}`);
    }

    const startTime = Date.now();

    // Apply browser options temporarily
    const originalConfig = { ...CONFIG };
    const effectiveConfig = applyBrowserOptions(browser_options, show_browser);
    Object.assign(CONFIG, effectiveConfig);

    try {
      // 1. Close all active sessions
      await sendProgress?.("Closing all active sessions...", 1, 12);
      log.info("  🛑 Closing all sessions...");
      await this.sessionManager.closeAllSessions();
      log.success("  ✅ All sessions closed");

      // 2. Clear all auth data
      await sendProgress?.("Clearing authentication data...", 2, 12);
      log.info("  🗑️  Clearing all auth data...");
      await this.authManager.clearAllAuthData();
      log.success("  ✅ Auth data cleared");

      // 3. Perform fresh setup
      await sendProgress?.("Starting fresh authentication...", 3, 12);
      log.info("  🌐 Starting fresh authentication setup...");
      const success = await this.authManager.performSetup(sendProgress);

      const durationSeconds = (Date.now() - startTime) / 1000;

      if (success) {
        await sendProgress?.("Re-authentication complete!", 12, 12);
        log.success(`✅ [TOOL] re_auth completed (${durationSeconds.toFixed(1)}s)`);
        return {
          success: true,
          data: {
            status: "authenticated",
            message:
              "Successfully re-authenticated with new account. All previous sessions have been closed.",
            authenticated: true,
            duration_seconds: durationSeconds,
          },
        };
      } else {
        log.error(`❌ [TOOL] re_auth failed (${durationSeconds.toFixed(1)}s)`);
        return {
          success: false,
          error: "Re-authentication failed or was cancelled",
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const durationSeconds = (Date.now() - startTime) / 1000;
      log.error(`❌ [TOOL] re_auth failed: ${errorMessage} (${durationSeconds.toFixed(1)}s)`);
      return {
        success: false,
        error: errorMessage,
      };
    } finally {
      // Restore original CONFIG
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Handle add_notebook tool
   */
  async handleAddNotebook(
    args: AddNotebookInput
  ): Promise<ToolResult<{ notebook: NotebookEntry }>> {
    log.info(`🔧 [TOOL] add_notebook called`);
    log.info(`  Name: ${args.name}`);

    try {
      const notebook = this.library.addNotebook(args);
      log.success(`✅ [TOOL] add_notebook completed: ${notebook.id}`);
      return {
        success: true,
        data: { notebook },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] add_notebook failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle list_notebooks tool
   */
  async handleListNotebooks(): Promise<ToolResult<{ notebooks: NotebookEntry[] }>> {
    log.info(`🔧 [TOOL] list_notebooks called`);

    try {
      const notebooks = this.library.listNotebooks();
      log.success(`✅ [TOOL] list_notebooks completed (${notebooks.length} notebooks)`);
      return {
        success: true,
        data: { notebooks },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] list_notebooks failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle get_notebook tool
   */
  async handleGetNotebook(args: { id: string }): Promise<ToolResult<{ notebook: NotebookEntry }>> {
    log.info(`🔧 [TOOL] get_notebook called`);
    log.info(`  ID: ${args.id}`);

    try {
      const notebook = this.library.getNotebook(args.id);
      if (!notebook) {
        log.warning(`⚠️  [TOOL] Notebook not found: ${args.id}`);
        return {
          success: false,
          error: `Notebook not found: ${args.id}`,
        };
      }

      log.success(`✅ [TOOL] get_notebook completed: ${notebook.name}`);
      return {
        success: true,
        data: { notebook },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] get_notebook failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle select_notebook tool
   */
  async handleSelectNotebook(args: {
    id: string;
  }): Promise<ToolResult<{ notebook: NotebookEntry }>> {
    log.info(`🔧 [TOOL] select_notebook called`);
    log.info(`  ID: ${args.id}`);

    try {
      const notebook = this.library.selectNotebook(args.id);
      log.success(`✅ [TOOL] select_notebook completed: ${notebook.name}`);
      return {
        success: true,
        data: { notebook },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] select_notebook failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle update_notebook tool
   */
  async handleUpdateNotebook(
    args: UpdateNotebookInput
  ): Promise<ToolResult<{ notebook: NotebookEntry }>> {
    log.info(`🔧 [TOOL] update_notebook called`);
    log.info(`  ID: ${args.id}`);

    try {
      const notebook = this.library.updateNotebook(args);
      log.success(`✅ [TOOL] update_notebook completed: ${notebook.name}`);
      return {
        success: true,
        data: { notebook },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] update_notebook failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle remove_notebook tool
   */
  async handleRemoveNotebook(args: {
    id: string;
  }): Promise<ToolResult<{ removed: boolean; closed_sessions: number }>> {
    log.info(`🔧 [TOOL] remove_notebook called`);
    log.info(`  ID: ${args.id}`);

    try {
      const notebook = this.library.getNotebook(args.id);
      if (!notebook) {
        log.warning(`⚠️  [TOOL] Notebook not found: ${args.id}`);
        return {
          success: false,
          error: `Notebook not found: ${args.id}`,
        };
      }

      const removed = this.library.removeNotebook(args.id);
      if (removed) {
        const closedSessions = await this.sessionManager.closeSessionsForNotebook(notebook.url);
        log.success(`✅ [TOOL] remove_notebook completed`);
        return {
          success: true,
          data: { removed: true, closed_sessions: closedSessions },
        };
      } else {
        log.warning(`⚠️  [TOOL] Notebook not found: ${args.id}`);
        return {
          success: false,
          error: `Notebook not found: ${args.id}`,
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] remove_notebook failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle search_notebooks tool
   */
  async handleSearchNotebooks(args: {
    query: string;
  }): Promise<ToolResult<{ notebooks: NotebookEntry[] }>> {
    log.info(`🔧 [TOOL] search_notebooks called`);
    log.info(`  Query: "${args.query}"`);

    try {
      const notebooks = this.library.searchNotebooks(args.query);
      log.success(`✅ [TOOL] search_notebooks completed (${notebooks.length} results)`);
      return {
        success: true,
        data: { notebooks },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] search_notebooks failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle get_library_stats tool
   */
  async handleGetLibraryStats(): Promise<ToolResult<LibraryStats>> {
    log.info(`🔧 [TOOL] get_library_stats called`);

    try {
      const stats = this.library.getStats();
      log.success(`✅ [TOOL] get_library_stats completed`);
      return {
        success: true,
        data: stats,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] get_library_stats failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Handle cleanup_data tool
   *
   * ULTRATHINK Deep Cleanup - scans entire system for ALL NotebookLM MCP files
   */
  async handleCleanupData(args: { confirm: boolean; preserve_library?: boolean }): Promise<
    ToolResult<{
      status: string;
      mode: string;
      preview?: {
        categories: Array<{
          name: string;
          description: string;
          paths: string[];
          totalBytes: number;
          optional: boolean;
        }>;
        totalPaths: number;
        totalSizeBytes: number;
      };
      result?: {
        deletedPaths: string[];
        failedPaths: string[];
        totalSizeBytes: number;
        categorySummary: Record<string, { count: number; bytes: number }>;
      };
    }>
  > {
    const { confirm, preserve_library = false } = args;

    log.info(`🔧 [TOOL] cleanup_data called`);
    log.info(`  Confirm: ${confirm}`);
    log.info(`  Preserve Library: ${preserve_library}`);

    const cleanupManager = new CleanupManager();

    try {
      // Always run in deep mode
      const mode = "deep";

      if (!confirm) {
        // Preview mode - show what would be deleted
        log.info(`  📋 Generating cleanup preview (mode: ${mode})...`);

        const preview = await cleanupManager.getCleanupPaths(mode, preserve_library);
        const platformInfo = cleanupManager.getPlatformInfo();

        log.info(
          `  Found ${preview.totalPaths.length} items (${cleanupManager.formatBytes(preview.totalSizeBytes)})`
        );
        log.info(`  Platform: ${platformInfo.platform}`);

        return {
          success: true,
          data: {
            status: "preview",
            mode,
            preview: {
              categories: preview.categories,
              totalPaths: preview.totalPaths.length,
              totalSizeBytes: preview.totalSizeBytes,
            },
          },
        };
      } else {
        // Cleanup mode - actually delete files
        log.info(`  🗑️  Performing cleanup (mode: ${mode})...`);

        const result = await cleanupManager.performCleanup(mode, preserve_library);

        if (result.success) {
          log.success(
            `✅ [TOOL] cleanup_data completed - deleted ${result.deletedPaths.length} items`
          );
        } else {
          log.warning(`⚠️  [TOOL] cleanup_data completed with ${result.failedPaths.length} errors`);
        }

        return {
          success: result.success,
          data: {
            status: result.success ? "completed" : "partial",
            mode,
            result: {
              deletedPaths: result.deletedPaths,
              failedPaths: result.failedPaths,
              totalSizeBytes: result.totalSizeBytes,
              categorySummary: result.categorySummary,
            },
          },
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] cleanup_data failed: ${errorMessage}`);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Resolve a notebook URL the same way `handleAskQuestion` does. Used by the
   * new source/audio tools so we don't duplicate the lookup logic.
   */
  private async resolveNotebookUrl(
    notebookId?: string,
    notebookUrl?: string,
    sessionId?: string
  ): Promise<string | undefined> {
    if (notebookUrl) return notebookUrl;
    if (notebookId) {
      const nb = this.library.getNotebook(notebookId);
      if (!nb) throw new Error(`Notebook not found in library: ${notebookId}`);
      return nb.url;
    }
    // A live session keeps its own notebook; falling through to the active
    // notebook would silently move the session to a different notebook.
    const live = sessionId ? this.sessionManager.getSession(sessionId) : null;
    if (live) return live.notebookUrl;
    const active = this.library.getActiveNotebook();
    return active?.url;
  }

  /**
   * Handle add_source tool (issue #25).
   */
  async handleAddSource(args: {
    type: "url" | "text" | "file";
    content: string;
    title?: string;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ result: AddSourceResult }>> {
    log.info(`🔧 [TOOL] add_source called (type=${args.type})`);
    const originalConfig = { ...CONFIG };
    if (args.show_browser !== undefined) {
      const effectiveConfig = applyBrowserOptions(undefined, args.show_browser);
      Object.assign(CONFIG, effectiveConfig);
    }
    const overrideHeadless = args.show_browser === undefined ? undefined : args.show_browser;
    try {
      const url = await this.resolveNotebookUrl(
        args.notebook_id,
        args.notebook_url,
        args.session_id
      );
      const session = await this.sessionManager.getOrCreateSession(
        args.session_id,
        url,
        overrideHeadless
      );
      const result = await session.addSource({
        type: args.type,
        content: args.content,
        title: args.title,
      });
      return { success: result.success, data: { result } };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] add_source failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Run `fn` against a notebook session with the same targeting and
   * `show_browser` handling as the other notebook tools.
   */
  private async withNotebookSession<T>(
    toolName: string,
    args: {
      session_id?: string;
      notebook_id?: string;
      notebook_url?: string;
      show_browser?: boolean;
    },
    fn: (session: Awaited<ReturnType<SessionManager["getOrCreateSession"]>>) => Promise<T>
  ): Promise<ToolResult<T>> {
    const originalConfig = { ...CONFIG };
    if (args.show_browser !== undefined) {
      Object.assign(CONFIG, applyBrowserOptions(undefined, args.show_browser));
    }
    try {
      const url = await this.resolveNotebookUrl(
        args.notebook_id,
        args.notebook_url,
        args.session_id
      );
      const session = await this.sessionManager.getOrCreateSession(
        args.session_id,
        url,
        args.show_browser
      );
      return { success: true, data: await fn(session) };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] ${toolName} failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Run `fn` on a scratch page (not tied to a notebook) with the usual
   * `show_browser` handling.
   */
  private async withScratchPage<T>(
    toolName: string,
    showBrowser: boolean | undefined,
    fn: (page: Page) => Promise<T>
  ): Promise<ToolResult<T>> {
    const originalConfig = { ...CONFIG };
    if (showBrowser !== undefined) {
      Object.assign(CONFIG, applyBrowserOptions(undefined, showBrowser));
    }
    try {
      return { success: true, data: await this.sessionManager.withScratchPage(fn, showBrowser) };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] ${toolName} failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Handle list_account_notebooks tool.
   */
  async handleListAccountNotebooks(args: { query?: string; show_browser?: boolean }): Promise<
    ToolResult<{
      count: number;
      notebooks: Array<AccountNotebook & { library_id: string | null }>;
    }>
  > {
    log.info(`🔧 [TOOL] list_account_notebooks called`);
    return this.withScratchPage("list_account_notebooks", args.show_browser, async (page) => {
      const libraryByUuid = new Map<string, string>();
      for (const nb of this.library.listNotebooks()) {
        const uuid = notebookIdFromUrl(nb.url);
        if (uuid) libraryByUuid.set(uuid, nb.id);
      }
      const query = args.query?.trim().toLowerCase();
      const notebooks = (await listAccountNotebooks(page))
        .filter((nb) => !query || nb.title.toLowerCase().includes(query))
        .map((nb) => ({ ...nb, library_id: libraryByUuid.get(nb.id) ?? null }));
      return { count: notebooks.length, notebooks };
    });
  }

  /**
   * Handle create_notebook tool.
   */
  async handleCreateNotebook(args: {
    title: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ id: string; url: string; title: string }>> {
    log.info(`🔧 [TOOL] create_notebook called (title=${args.title})`);
    if (!args.title?.trim()) {
      return { success: false, error: "`title` is required." };
    }
    return this.withScratchPage("create_notebook", args.show_browser, (page) =>
      createNotebook(page, args.title)
    );
  }

  /**
   * Handle list_sources tool.
   */
  async handleListSources(args: {
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ session_id: string; count: number; sources: SourceEntry[] }>> {
    log.info(`🔧 [TOOL] list_sources called`);
    return this.withNotebookSession("list_sources", args, async (session) => {
      const sources = await session.listSources();
      return { session_id: session.sessionId, count: sources.length, sources };
    });
  }

  /**
   * Handle remove_source tool.
   */
  async handleRemoveSource(args: {
    title?: string;
    index?: number;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ result: RemoveSourceResult }>> {
    log.info(
      `🔧 [TOOL] remove_source called (title=${args.title ?? "-"} index=${args.index ?? "-"})`
    );
    if (args.title === undefined && args.index === undefined) {
      return { success: false, error: "Pass `title` or `index` (see list_sources)." };
    }
    const outcome = await this.withNotebookSession("remove_source", args, async (session) => ({
      result: await session.removeSource({ title: args.title, index: args.index }),
    }));
    if (outcome.success && outcome.data && !outcome.data.result.success) {
      return { success: false, error: outcome.data.result.message, data: outcome.data };
    }
    return outcome;
  }

  /**
   * Handle generate_audio tool (issue #11).
   */
  async handleGenerateAudio(args: {
    custom_prompt?: string;
    format?: string;
    timeout_ms?: number;
    wait_for_completion?: boolean;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ result: AudioGenerationResult }>> {
    log.info(`🔧 [TOOL] generate_audio called`);
    const originalConfig = { ...CONFIG };
    if (args.show_browser !== undefined) {
      Object.assign(CONFIG, applyBrowserOptions(undefined, args.show_browser));
    }
    const overrideHeadless = args.show_browser === undefined ? undefined : args.show_browser;
    try {
      const url = await this.resolveNotebookUrl(
        args.notebook_id,
        args.notebook_url,
        args.session_id
      );
      const session = await this.sessionManager.getOrCreateSession(
        args.session_id,
        url,
        overrideHeadless
      );
      const result = await session.generateAudio({
        customPrompt: args.custom_prompt,
        format: args.format,
        timeoutMs: args.timeout_ms,
        waitForCompletion: args.wait_for_completion ?? false,
      });
      // `started` and `in_progress` count as success — the generation is on
      // its way; the caller polls `get_audio_status` for completion.
      const ok =
        result.status === "ready" || result.status === "started" || result.status === "in_progress";
      return { success: ok, data: { result } };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] generate_audio failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Handle get_audio_status tool — non-blocking poll for Audio Overview state.
   */
  async handleGetAudioStatus(args: {
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ result: AudioGenerationResult }>> {
    log.info(`🔧 [TOOL] get_audio_status called`);
    const originalConfig = { ...CONFIG };
    if (args.show_browser !== undefined) {
      Object.assign(CONFIG, applyBrowserOptions(undefined, args.show_browser));
    }
    const overrideHeadless = args.show_browser === undefined ? undefined : args.show_browser;
    try {
      const url = await this.resolveNotebookUrl(
        args.notebook_id,
        args.notebook_url,
        args.session_id
      );
      const session = await this.sessionManager.getOrCreateSession(
        args.session_id,
        url,
        overrideHeadless
      );
      const result = await session.getAudioStatus();
      return { success: true, data: { result } };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] get_audio_status failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      Object.assign(CONFIG, originalConfig);
    }
  }

  /**
   * Handle download_audio tool (issue #11).
   */
  async handleDownloadAudio(args: {
    destination_dir: string;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ result: DownloadAudioResult }>> {
    log.info(`🔧 [TOOL] download_audio called`);
    const originalConfig = { ...CONFIG };
    if (args.show_browser !== undefined) {
      Object.assign(CONFIG, applyBrowserOptions(undefined, args.show_browser));
    }
    const overrideHeadless = args.show_browser === undefined ? undefined : args.show_browser;
    try {
      const url = await this.resolveNotebookUrl(
        args.notebook_id,
        args.notebook_url,
        args.session_id
      );
      const session = await this.sessionManager.getOrCreateSession(
        args.session_id,
        url,
        overrideHeadless
      );
      const result = await session.downloadAudio(args.destination_dir);
      return { success: result.success, data: { result } };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error(`❌ [TOOL] download_audio failed: ${msg}`);
      return { success: false, error: msg };
    } finally {
      Object.assign(CONFIG, originalConfig);
    }
  }

  /** Validate a Studio output type argument. */
  private static parseStudioType(value: unknown, required: boolean): StudioOutputType | undefined {
    if (value === undefined || value === null || value === "") {
      if (required)
        throw new Error(`\`type\` is required: one of ${STUDIO_OUTPUT_TYPES.join(", ")}.`);
      return undefined;
    }
    if (!(STUDIO_OUTPUT_TYPES as readonly string[]).includes(String(value))) {
      throw new Error(`Unknown type "${value}". Valid types: ${STUDIO_OUTPUT_TYPES.join(", ")}.`);
    }
    return value as StudioOutputType;
  }

  /**
   * Handle generate_studio_output tool.
   */
  async handleGenerateStudioOutput(args: {
    type: string;
    format?: string;
    instructions?: string;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ session_id: string; output: StudioOutput; message: string }>> {
    log.info(
      `🔧 [TOOL] generate_studio_output called (type=${args.type} format=${args.format ?? "-"})`
    );
    let type: StudioOutputType;
    try {
      type = ToolHandlers.parseStudioType(args.type, true)!;
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
    return this.withNotebookSession("generate_studio_output", args, async (session) => {
      const { output } = await session.withNotebookPage((page) =>
        generateStudioOutput(page, { type, format: args.format, instructions: args.instructions })
      );
      return {
        session_id: session.sessionId,
        output,
        message:
          output.status === "ready"
            ? "Ready. Fetch it with get_studio_output."
            : "Generation started. Poll list_studio_outputs until its status is ready " +
              "(mind maps and reports take seconds; audio, video and slides several minutes), " +
              "then call get_studio_output with this id.",
      };
    });
  }

  /**
   * Handle list_studio_outputs tool.
   */
  async handleListStudioOutputs(args: {
    type?: string;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ session_id: string; count: number; outputs: StudioOutput[] }>> {
    log.info(`🔧 [TOOL] list_studio_outputs called`);
    let type: StudioOutputType | undefined;
    try {
      type = ToolHandlers.parseStudioType(args.type, false);
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
    return this.withNotebookSession("list_studio_outputs", args, async (session) => {
      const all = await session.withNotebookPage((page) => listStudioOutputs(page));
      const outputs = type ? all.filter((o) => o.type === type) : all;
      return { session_id: session.sessionId, count: outputs.length, outputs };
    });
  }

  /**
   * Handle get_studio_output tool.
   */
  async handleGetStudioOutput(args: {
    id?: string;
    type?: string;
    destination_dir?: string;
    file_format?: string;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ session_id: string; result: StudioOutputContent }>> {
    log.info(`🔧 [TOOL] get_studio_output called (id=${args.id ?? "-"} type=${args.type ?? "-"})`);
    let type: StudioOutputType | undefined;
    try {
      type = ToolHandlers.parseStudioType(args.type, false);
      if (!args.id && !type) throw new Error("Pass `id` (from list_studio_outputs) or `type`.");
      if (
        args.file_format !== undefined &&
        args.file_format !== "pdf" &&
        args.file_format !== "pptx"
      ) {
        throw new Error('`file_format` must be "pdf" or "pptx".');
      }
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
    return this.withNotebookSession("get_studio_output", args, async (session) => ({
      session_id: session.sessionId,
      result: await session.withNotebookPage((page) =>
        getStudioOutput(page, {
          id: args.id,
          type,
          destinationDir: args.destination_dir,
          fileFormat: args.file_format as "pdf" | "pptx" | undefined,
        })
      ),
    }));
  }

  /**
   * Handle delete_studio_output tool.
   */
  async handleDeleteStudioOutput(args: {
    id: string;
    session_id?: string;
    notebook_id?: string;
    notebook_url?: string;
    show_browser?: boolean;
  }): Promise<ToolResult<{ result: DeleteStudioResult }>> {
    log.info(`🔧 [TOOL] delete_studio_output called (id=${args.id})`);
    if (!args.id || !String(args.id).trim()) {
      return { success: false, error: "Pass the `id` of the output (see list_studio_outputs)." };
    }
    const outcome = await this.withNotebookSession(
      "delete_studio_output",
      args,
      async (session) => ({
        result: await session.withNotebookPage((page) => deleteStudioOutput(page, args.id)),
      })
    );
    if (outcome.success && outcome.data && !outcome.data.result.success) {
      return { success: false, error: outcome.data.result.message, data: outcome.data };
    }
    return outcome;
  }

  /**
   * Cleanup all resources (called on server shutdown)
   */
  async cleanup(): Promise<void> {
    log.info(`🧹 Cleaning up tool handlers...`);
    await this.sessionManager.closeAllSessions();
    log.success(`✅ Tool handlers cleanup complete`);
  }
}
