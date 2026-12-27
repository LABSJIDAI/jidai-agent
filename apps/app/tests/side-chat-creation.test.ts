import { expect, test } from "bun:test";
import { consumePendingChatSeed, setPendingChatSeed } from "../src/react-app/domains/session/chat/pending-chat-seed";

test("another open composer cannot consume a side conversation's selected text", () => {
  setPendingChatSeed("Selected passage", undefined, "second");
  expect(consumePendingChatSeed("first")).toBeNull();
  expect(consumePendingChatSeed()).toBeNull();
  expect(consumePendingChatSeed("second")?.draft).toBe("Selected passage");
  expect(consumePendingChatSeed("second")).toBeNull();
});
