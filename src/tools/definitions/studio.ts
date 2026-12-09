/**
 * MCP tool definitions for NotebookLM Studio outputs: audio, video, slides,
 * infographic, mind map, report, flashcards and quiz.
 */

import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { STUDIO_OUTPUT_TYPES } from "../../notebooklm/studio.js";
import { sharedNotebookTargeting } from "./sources.js";

const showBrowser = {
  type: "boolean",
  description: "Show the browser window for debugging. Default: false.",
};

const outputId = {
  type: "string",
  description:
    "Output id from `list_studio_outputs` or `generate_studio_output` " +
    "(`output.id`). An artifact URL (`…/artifact/<id>`) also works.",
};

export const generateStudioOutputTool: Tool = {
  name: "generate_studio_output",
  description:
    "Create a Studio output from the notebook's sources. Returns as soon " +
    "as generation starts, with the new output's `id` and `status`.\n\n" +
    "Types and formats:\n" +
    "  • `audio`: podcast-style overview; format `deep_dive` (default), `brief`, `critique`, `debate`\n" +
    "  • `video`: format `short` (vertical 9:16, default) or `explainer` (16:9)\n" +
    "  • `slides`: format `detailed` (default) or `presenter`\n" +
    "  • `report`: format `briefing` (default), `study_guide`, `blog_post`, or " +
    "`custom` (needs `instructions`)\n" +
    "  • `infographic`: style `auto` (default), `kawaii`, `clay`, `sketch`, `anime`, " +
    "`editorial`, `instructional`, `bento_grid`, `bricks`, `scientific`, `professional`\n" +
    "  • `comic`: style `default`, `watercolor`, `kawaii`, `fantasy`\n" +
    "  • `mind_map`, `flashcards`, `quiz`: no format choice\n\n" +
    "Mind maps, reports, flashcards and quizzes are usually ready within a " +
    "minute; audio, video, slides, infographics and comics take several minutes. Poll " +
    "`list_studio_outputs` until `status` is `ready`, then call " +
    "`get_studio_output`. Each call creates a new output and uses the " +
    "account's daily generation quota.",
  inputSchema: {
    type: "object",
    properties: {
      type: {
        type: "string",
        enum: [...STUDIO_OUTPUT_TYPES],
        description: "Kind of output to create.",
      },
      format: {
        type: "string",
        description:
          "Format or visual style for audio, video, slides, report, infographic or comic " +
          "(see the tool description).",
      },
      instructions: {
        type: "string",
        description:
          'What to focus on, e.g. "Explain the API authentication flow for ' +
          'beginners". For reports with a template it is appended to the ' +
          "template's prompt.",
      },
      show_browser: showBrowser,
      ...sharedNotebookTargeting,
    },
    required: ["type"],
  },
  annotations: {
    title: "Generate Studio output",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
};

export const listStudioOutputsTool: Tool = {
  name: "list_studio_outputs",
  description:
    "List the notebook's Studio outputs (most recently finished first) " +
    "with `id`, `type`, `title`, `details` and `status` (`generating` or " +
    "`ready`). Use it to poll a generation and to find ids for " +
    "`get_studio_output` and `delete_studio_output`.",
  inputSchema: {
    type: "object",
    properties: {
      type: {
        type: "string",
        enum: [...STUDIO_OUTPUT_TYPES],
        description: "Only list outputs of this kind.",
      },
      show_browser: showBrowser,
      ...sharedNotebookTargeting,
    },
  },
  annotations: {
    title: "List Studio outputs",
    readOnlyHint: true,
    openWorldHint: true,
  },
};

export const getStudioOutputTool: Tool = {
  name: "get_studio_output",
  description:
    "Fetch a ready Studio output, chosen by `id` or by `type` (then the most " +
    "recent ready one).\n\n" +
    "  • `audio` (.m4a), `video` (.mp4), `infographic` (.png), `slides` " +
    "(.pdf, or .pptx with `file_format`), `comic` (.pdf): saved into `destination_dir`, " +
    "which is required; the saved path is returned in `result.filePath`.\n" +
    "  • `report`, `flashcards`, `quiz`, `mind_map`: returned as markdown in " +
    "`result.markdown` (flashcards, quiz and mind map also as structured " +
    "`result.data`, quiz with correct answers and explanations). With " +
    "`destination_dir` the markdown is also saved as a `.md` file.\n\n" +
    'If the output is still generating, returns `status: "generating"` and ' +
    "nothing else.",
  inputSchema: {
    type: "object",
    properties: {
      id: outputId,
      type: {
        type: "string",
        enum: [...STUDIO_OUTPUT_TYPES],
        description: "Pick the most recent ready output of this kind when `id` is not given.",
      },
      destination_dir: {
        type: "string",
        description:
          "Absolute directory to save into (created if missing). Required for " +
          "audio, video, infographic and slides.",
      },
      file_format: {
        type: "string",
        enum: ["pdf", "pptx"],
        description: "Slides only: `pdf` (default) or `pptx`.",
      },
      show_browser: showBrowser,
      ...sharedNotebookTargeting,
    },
  },
  annotations: {
    title: "Get Studio output",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
};

export const deleteStudioOutputTool: Tool = {
  name: "delete_studio_output",
  description:
    "Permanently delete one Studio output by `id`. This cannot be undone; " +
    "confirm with the user first.",
  inputSchema: {
    type: "object",
    properties: {
      id: outputId,
      show_browser: showBrowser,
      ...sharedNotebookTargeting,
    },
    required: ["id"],
  },
  annotations: {
    title: "Delete Studio output",
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  },
};

export const studioTools: Tool[] = [
  generateStudioOutputTool,
  listStudioOutputsTool,
  getStudioOutputTool,
  deleteStudioOutputTool,
];
