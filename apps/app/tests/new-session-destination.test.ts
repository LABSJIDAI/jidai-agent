import { expect, test } from "bun:test";
import { draftWorkspaceChangeBlocked, newSessionDraftOwnerKey } from "../src/react-app/domains/session/chat/new-session-destination";

const home = "home";
const folder = "folder";

test("a draft belongs to its folder, group or main chat, and one with files stays in its folder", () => {
  const destination = { workspaceId: home };
  const keys = [destination, { ...destination, groupId: "a" }, { ...destination, parent: { ...destination, sessionId: "a", title: "Parent" } }, { workspaceId: folder }]
    .map(item => newSessionDraftOwnerKey("local", item));
  expect(new Set(keys).size).toBe(4);
  const state = { draft: "Read file:///notes.txt", attachments: [], mentions: {}, pasteParts: [], revertMessageId: null };
  expect(draftWorkspaceChangeBlocked(home, folder, state)).toBe(true);
  expect(draftWorkspaceChangeBlocked(home, home, state)).toBe(false);
  expect(draftWorkspaceChangeBlocked(home, folder, { ...state, draft: "Read @notes.txt", mentions: { "notes.txt": "file" } })).toBe(true);
  expect(draftWorkspaceChangeBlocked(home, folder, { ...state, draft: "Start here" })).toBe(false);
});
