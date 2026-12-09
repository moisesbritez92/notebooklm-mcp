# Tools

Every tool registered in v2.0.0, with parameter schema, an example invocation (MCP `tools/call` arguments shape), and the expected return shape. New v2 tools are flagged.

The server returns each tool result wrapped as `{ "success": true, "data": <object> }` (or `{ "success": false, "error": <string> }`). The shapes below describe the inner `data`.

---

## ask_question

Ask a question against a notebook. Reuses an existing browser session when `session_id` is supplied. Citation extraction reads the DOM citation panel after the answer settles.

**v2 additions**: `source_format`, `_provenance` envelope on the result, AI-generated answer prefix.

### Parameters

| Name | Type | Required | Notes |
|---|---|---|---|
| `question` | string | yes | The question to ask. |
| `session_id` | string | no | Reuse an existing session for context. Omit to create a new one. |
| `notebook_id` | string | no | Library notebook ID. Falls back to active notebook. |
| `notebook_url` | string | no | Ad-hoc NotebookLM URL. Overrides `notebook_id`. |
| `source_format` | `none` \| `inline` \| `footnotes` \| `json` | no | Citation rendering. Default `none`. |
| `show_browser` | bool | no | Shorthand for `browser_options.show`. |
| `browser_options` | object | no | Per-call browser overrides — see [`docs/configuration.md`](./configuration.md#per-call-browser-options). |

### Example

```json
{
  "name": "ask_question",
  "arguments": {
    "question": "How does the OAuth refresh token rotation work?",
    "notebook_id": "auth-notebook",
    "source_format": "footnotes"
  }
}
```

### Return shape

```jsonc
{
  "status": "success",
  "question": "How does the OAuth refresh token rotation work?",
  "answer": "[AI-GENERATED ...] The refresh token is rotated each ...\n\nSources:\n[1] auth-spec.pdf — ...",
  "session_id": "ses_…",
  "notebook_url": "https://notebooklm.google.com/notebook/…",
  "session_info": {
    "age_seconds": 12,
    "message_count": 3,
    "last_activity": "2026-04-30T12:00:00.000Z"
  },
  "_provenance": {
    "provider": "google-notebooklm",
    "model": "gemini-2.5",
    "via": "chrome-automation",
    "grounding": "user-uploaded-documents",
    "ai_generated": true
  },
  "source_format": "footnotes",
  "sources": [
    { "index": 1, "title": "auth-spec.pdf", "excerpt": "Refresh tokens MUST be rotated…" }
  ]
}
```

`sources` is omitted when `source_format=none` or when no citations were found.

---

## add_source — new in v2

Add a source to a notebook: `type=url` (website or YouTube link), `type=text` (paste) or `type=file` (upload a local file — PDF, Markdown, TXT, DOCX, audio, images, …). Google-Drive imports are not supported.

### Parameters

| Name | Type | Required | Notes |
|---|---|---|---|
| `type` | `url` \| `text` \| `file` | yes | |
| `content` | string | yes | URL when `type=url`, raw text when `type=text`, absolute file path when `type=file`. |
| `title` | string | no | Optional display title. NotebookLM picks a default. |
| `session_id` | string | no | Reuse an existing browser session. |
| `notebook_id` | string | no | Library notebook ID. |
| `notebook_url` | string | no | Ad-hoc URL. Overrides `notebook_id`. |

### Example

```json
{
  "name": "add_source",
  "arguments": {
    "type": "url",
    "content": "https://docs.n8n.io/code/builtin/json-jmespath/",
    "title": "n8n JMESPath builtin"
  }
}
```

### Return shape

```jsonc
{
  "status": "success",
  "type": "url",
  "title": "n8n JMESPath builtin",
  "source_count_before": 12,
  "source_count_after": 13,
  "added": true
}
```

---

## list_sources

List the notebook's sources as shown in the sidebar. Read-only.

Accepts `session_id`, `notebook_id`, `notebook_url`, `show_browser`.

```json
{ "count": 2, "sources": [
  { "index": 1, "title": "Example Domain", "icon": "", "selected": true },
  { "index": 2, "title": "paper.pdf", "icon": "picture_as_pdf", "selected": true }
] }
```

`title` is the sidebar text (long titles end in "…"). `icon` is the row's Material-Symbols name — empty for web pages. `selected` tells whether the source is included in chat answers. Pasted text and saved notes appear in the same list.

## remove_source

Permanently delete one source. Confirm with the user first.

| Name | Type | Required | Notes |
|---|---|---|---|
| `title` | string | one of | Exact title, or a part matching exactly one source. |
| `index` | number | one of | 1-based position from `list_sources`. With `title`, both must agree. |

Ambiguous or unmatched titles are refused with the candidate list. Before confirming, the tool checks that NotebookLM's "Delete …?" dialog names the intended source, and success means that title is gone from the list.

## generate_studio_output

Create a Studio output from the notebook's sources. Returns as soon as generation starts.

| Name | Type | Required | Notes |
|---|---|---|---|
| `type` | string | yes | `audio`, `video`, `slides`, `infographic`, `comic`, `mind_map`, `report`, `flashcards`, `quiz`. |
| `format` | string | no | See below. Omitted = NotebookLM's default. |
| `instructions` | string | no | Focus prompt. For a report template it is appended to the template's prompt. |
| `show_browser` | boolean | no | |
| `session_id` / `notebook_id` / `notebook_url` | string | no | |

| Type | Formats (first is the default) |
|---|---|
| `audio` | `deep_dive`, `brief`, `critique`, `debate` |
| `video` | `short` (9:16), `explainer` (16:9) |
| `slides` | `detailed`, `presenter` |
| `report` | `briefing`, `study_guide`, `blog_post`, `custom` (needs `instructions`) |
| `infographic` | `auto`, `kawaii`, `clay`, `sketch`, `anime`, `editorial`, `instructional`, `bento_grid`, `bricks`, `scientific`, `professional` |
| `comic` | `default`, `watercolor`, `kawaii`, `fantasy` |

```json
{ "name": "generate_studio_output", "arguments": { "type": "audio", "format": "brief", "instructions": "Focus on the migration plan" } }
```

Returns `{ session_id, output: { id, type, title, details, status }, message }`. Mind maps, reports, flashcards and quizzes are usually ready within a minute; audio, video, slides, infographics and comics take several minutes. Every call creates a new output and counts against the account's daily quota.

## list_studio_outputs

List the notebook's Studio outputs, most recently finished first. Read-only. Optional `type` filter.

Each entry: `id`, `type` (`unknown` for kinds this server does not know yet, with the raw `typeCode`), `title`, `details` (subtitle as shown, UI language) and `status` (`generating` or `ready`). Poll it to follow a generation.

## get_studio_output

Fetch a ready output by `id`, or by `type` (then the most recent ready one).

| Name | Type | Required | Notes |
|---|---|---|---|
| `id` | string | one of | From `list_studio_outputs`; an artifact URL also works. |
| `type` | string | one of | |
| `destination_dir` | string | for media | Absolute directory, created if missing. |
| `file_format` | string | no | Slides only: `pdf` (default) or `pptx`. |

| Type | Result |
|---|---|
| `audio` | `.m4a` file |
| `video` | `.mp4` file |
| `infographic` | `.png` file |
| `slides` | `.pdf` or `.pptx` file |
| `comic` | file (see CHANGELOG) |
| `report` | `markdown` |
| `flashcards` | `markdown` (front/back) and `data` |
| `quiz` | `markdown` (options, correct answers ✅, explanations, hints) and `data` |
| `mind_map` | `markdown` (nested list) and `data` (tree) |

Files never overwrite: an existing name gets a ` (1)` suffix. For text kinds, `destination_dir` also saves the markdown as a `.md` file. A still-generating output returns `status: "generating"` only.

## delete_studio_output

Permanently delete one output by `id`. Destructive; confirm with the user first. Success means the output is gone from the list.

## generate_audio / get_audio_status / download_audio

The original audio-only chain, now built on the Studio tools.

- `generate_audio` (`custom_prompt`, `format`, `wait_for_completion`, `timeout_ms` default 900000): returns `status` `started`, `in_progress` (one is already generating) or `ready` with `alreadyExisted: true`. It never creates a second Audio Overview; use `generate_studio_output` for that.
- `get_audio_status`: `not_started`, `in_progress` or `ready`, with `artifactId` and `title`.
- `download_audio` (`destination_dir`): saves the most recent ready Audio Overview as `.m4a`; returns `{ success, filePath, bytes }`.

---

## list_account_notebooks

List the notebooks in the signed-in NotebookLM account — not just the local library. Read-only.

| Name | Type | Required | Notes |
|---|---|---|---|
| `query` | string | no | Case-insensitive filter on the title. |
| `show_browser` | boolean | no | |

Each entry: `id` (UUID), `url`, `title`, `sourceCount`, `subtitle` (as shown, UI language), `owned` (false for notebooks shared with the user) and `library_id` (local library id, or null). The list merges the home page's "My notebooks" tab, which is complete, with the "All" view, which adds shared notebooks.

## create_notebook

Create a new, empty notebook and set its title. The title is verified after a page reload, so a returned success means it was saved.

| Name | Type | Required | Notes |
|---|---|---|---|
| `title` | string | yes | |
| `show_browser` | boolean | no | |

Returns `{ id, url, title }`. Follow with `add_source` (`notebook_url: url`) and, to keep it, `add_notebook`.

## add_notebook

Add a NotebookLM share-URL to the local library. The tool description enforces a confirmation workflow on the host agent — do not call without explicit user consent.

### Parameters

| Name | Type | Required | Notes |
|---|---|---|---|
| `url` | string | yes | NotebookLM share URL. |
| `name` | string | yes | Display name. |
| `description` | string | yes | Short description of the notebook content. |
| `topics` | string[] | yes | Topics covered. |
| `content_types` | string[] | no | e.g. `["documentation", "examples"]`. |
| `use_cases` | string[] | no | When to consult this notebook. |
| `tags` | string[] | no | Optional organizational tags. |

### Return shape

```jsonc
{
  "status": "added",
  "id": "nb_abcd",
  "name": "n8n Documentation",
  "active": true
}
```

---

## list_notebooks

No parameters. Returns the full library.

### Return shape

```jsonc
{
  "active_notebook_id": "nb_abcd",
  "notebooks": [
    {
      "id": "nb_abcd",
      "name": "n8n Documentation",
      "url": "https://notebooklm.google.com/notebook/…",
      "description": "n8n core + builtin nodes",
      "topics": ["workflow automation", "n8n"],
      "use_cases": ["building n8n workflows"],
      "tags": ["docs"],
      "use_count": 42
    }
  ]
}
```

---

## get_notebook

| Name | Type | Required |
|---|---|---|
| `id` | string | yes |

Returns one entry from `list_notebooks`.

---

## select_notebook

Set a notebook as the active default.

| Name | Type | Required |
|---|---|---|
| `id` | string | yes |

### Return shape

```jsonc
{ "status": "active", "id": "nb_abcd", "name": "n8n Documentation" }
```

---

## update_notebook

| Name | Type | Required |
|---|---|---|
| `id` | string | yes |
| `name` | string | no |
| `description` | string | no |
| `topics` | string[] | no |
| `content_types` | string[] | no |
| `use_cases` | string[] | no |
| `tags` | string[] | no |
| `url` | string | no |

Returns the updated entry.

---

## remove_notebook

Removes the entry from the local library only — does not delete the notebook in NotebookLM.

| Name | Type | Required |
|---|---|---|
| `id` | string | yes |

---

## search_notebooks

Searches name, description, topics, tags.

| Name | Type | Required |
|---|---|---|
| `query` | string | yes |

Returns an array of matching entries.

---

## get_library_stats

No parameters. Returns total notebooks, total queries, top-used notebooks.

---

## list_sessions

No parameters. Returns active sessions with age, message count, last-activity timestamp.

---

## close_session

| Name | Type | Required |
|---|---|---|
| `session_id` | string | yes |

---

## reset_session

Clears chat history while keeping the same `session_id`.

| Name | Type | Required |
|---|---|---|
| `session_id` | string | yes |

---

## get_health

No parameters.

### Return shape

```jsonc
{
  "status": "ok",
  "authenticated": true,
  "active_sessions": 1,
  "version": "2.0.0",
  "config": {
    "headless": true,
    "stealth_enabled": true,
    "max_sessions": 10,
    "answer_timeout_ms": 600000
  }
}
```

When `authenticated=false` the response also carries a `troubleshooting_tip` pointing at `setup_auth` / `cleanup_data`.

---

## setup_auth

Opens a visible Chrome for first-time Google login.

| Name | Type | Required | Notes |
|---|---|---|---|
| `show_browser` | bool | no | Default `true` for setup. |
| `browser_options` | object | no | Same shape as `ask_question`. |

Returns immediately after the window is opened. The user has up to 10 minutes to complete the login. Verify with `get_health` afterwards.

---

## re_auth

Closes all sessions, deletes saved cookies + Chrome profile, opens a fresh login window.

| Name | Type | Required | Notes |
|---|---|---|---|
| `show_browser` | bool | no | Default `true`. |
| `browser_options` | object | no | |

---

## cleanup_data

Categorised preview + delete of every NotebookLM MCP file the server can find on the system. Designed for fresh-start workflows.

| Name | Type | Required | Notes |
|---|---|---|---|
| `confirm` | bool | yes | `false` = preview only. `true` = delete after preview was reviewed. |
| `preserve_library` | bool | no | Keep `library.json` while wiping everything else. Default `false`. |

Workflow:

1. `cleanup_data({ confirm: false, preserve_library: true })` — see what will be deleted.
2. Close all Chrome instances.
3. `cleanup_data({ confirm: true, preserve_library: true })` — execute.

---

## Resources (read-only)

| URI | Purpose |
|---|---|
| `notebooklm://library` | JSON view of the full library. |
| `notebooklm://library/{id}` | One notebook by ID. The `{id}` template autocompletes from the library. |
| `notebooklm://metadata` | Deprecated. Use `notebooklm://library` instead. |

The MCP server does not respond to `mcp://notebooklm` — that URI scheme never existed. Use `notebooklm://`.
