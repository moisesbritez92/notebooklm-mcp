import { test } from "node:test";
import assert from "node:assert/strict";
import { notebookIdFromUrl } from "../src/notebooklm/notebooks.js";

test("notebookIdFromUrl reads the UUID from current, legacy and relative URLs", () => {
  const id = "0f4c2a1e-5b7d-4e2a-9c3b-1a2b3c4d5e6f";
  assert.equal(notebookIdFromUrl(`https://notebook.google.com/notebook/${id}`), id);
  assert.equal(
    notebookIdFromUrl(`https://notebooklm.google.com/notebook/${id}?addSource=true`),
    id
  );
  assert.equal(notebookIdFromUrl(`/notebook/${id.toUpperCase()}`), id);
  assert.equal(notebookIdFromUrl("https://notebook.google.com/"), null);
  assert.equal(notebookIdFromUrl("/notebook/not-a-uuid"), null);
});
