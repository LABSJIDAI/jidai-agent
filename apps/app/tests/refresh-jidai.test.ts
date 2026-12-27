import { afterAll, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClient } from "@tanstack/react-query";

import { APP_ACTIONS } from "../src/react-app/kernel/app-actions";
import { refreshJidai } from "../src/react-app/shell/refresh-jidai";

const ownsDom = !GlobalRegistrator.isRegistered && typeof document === "undefined";
beforeAll(() => { if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" }); });
afterAll(async () => { if (ownsDom) await GlobalRegistrator.unregister(); });

test("Refresh Jidai is an action the command palette offers", () => {
  const action = APP_ACTIONS.find((entry) => entry.id === "app.refresh");
  expect(action?.label).toBe("Refresh Jidai");
  expect(action?.keywords).toContain("refetch");
});

test("refreshing refetches every loaded query and every workspace's sessions", async () => {
  const queryClient = new QueryClient();
  await queryClient.fetchQuery({ queryKey: ["agents", "list"], queryFn: () => [] as string[] });
  const reloaded: string[] = [];
  refreshJidai({ queryClient, workspaceIds: ["ws_1", "ws_2"], reloadWorkspaceSessions: (id) => { reloaded.push(id); } });
  expect(queryClient.getQueryState(["agents", "list"])?.isInvalidated).toBe(true);
  expect(reloaded).toEqual(["ws_1", "ws_2"]);
});
