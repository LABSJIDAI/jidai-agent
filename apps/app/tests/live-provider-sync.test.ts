import { describe, expect, test } from "bun:test";
import { shouldRefreshProvidersForReloadEvent, usesLiveProviderSync } from "../src/react-app/domains/connections/provider-auth/live-provider-sync";

const v1 = "http://localhost:4096";
const v2 = "http://localhost:8787/engine2";

describe("live provider sync ownership", () => {
  for (const baseUrl of [v1, v2]) {
    for (const liveProviderSync of [false, true]) {
      test(`${baseUrl} engine provider ownership ${liveProviderSync}`, () => {
        const live = usesLiveProviderSync({ baseUrl,
          status: { enabled: true, chatRouting: true, liveProviderSync } });
        expect(live).toBe(baseUrl === v2 && liveProviderSync);
        expect(shouldRefreshProvidersForReloadEvent(live)).toBe(!(baseUrl === v2 && liveProviderSync));
      });
    }
  }

  test("disabled V2 routing cannot own live sync", () => {
    expect(usesLiveProviderSync({ baseUrl: v2,
      status: { enabled: true, chatRouting: false, liveProviderSync: true } })).toBe(false);
    expect(usesLiveProviderSync({ baseUrl: v2,
      status: { enabled: false, chatRouting: true, liveProviderSync: true } })).toBe(false);
  });

  test("missing effective server ownership defaults off, never trusts an old server", () => {
    expect(usesLiveProviderSync({ baseUrl: v2 })).toBe(false);
    expect(usesLiveProviderSync({ baseUrl: v2,
      status: { enabled: true, chatRouting: true } })).toBe(false);
  });
});
