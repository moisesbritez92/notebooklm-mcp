/**
 * Tools that act on the signed-in Google account's notebooks (not the
 * local library): list what exists on NotebookLM, and create a notebook.
 */

import type { Tool } from "@modelcontextprotocol/sdk/types.js";

const showBrowser = {
  type: "boolean",
  description: "Show the browser window for debugging. Default: false.",
};

export const listAccountNotebooksTool: Tool = {
  name: "list_account_notebooks",
  description:
    "List the notebooks that exist in the user's NotebookLM account " +
    "(read from the NotebookLM home page), unlike `list_notebooks`, which " +
    "lists only the local library.\n\n" +
    "Each entry has `id` (notebook UUID), `url`, `title`, `sourceCount`, " +
    "the card `subtitle` (date · sources, in the UI language) and " +
    "`library_id` when the notebook is already in the local library. To use " +
    "one that is not, pass its `url` as `notebook_url` to other tools, or " +
    "register it with `add_notebook`.",
  inputSchema: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Optional case-insensitive filter on the notebook title.",
      },
      show_browser: showBrowser,
    },
  },
  annotations: {
    title: "List NotebookLM account notebooks",
    readOnlyHint: true,
    openWorldHint: true,
  },
};

export const createNotebookTool: Tool = {
  name: "create_notebook",
  description:
    "Create a new, empty notebook in the user's NotebookLM account and give " +
    "it a title. Returns its `id` and `url`.\n\n" +
    "Next steps: add content with `add_source` (pass the returned `url` as " +
    "`notebook_url`), and register it in the local library with " +
    "`add_notebook` if the user wants to reuse it.",
  inputSchema: {
    type: "object",
    properties: {
      title: {
        type: "string",
        description: "Title of the new notebook.",
      },
      show_browser: showBrowser,
    },
    required: ["title"],
  },
  annotations: {
    title: "Create NotebookLM notebook",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
};

export const accountNotebookTools: Tool[] = [listAccountNotebooksTool, createNotebookTool];
