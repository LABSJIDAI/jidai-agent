import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { buildPlusMenuModel } from "../src/react-app/domains/session/surface/composer/composer-plus-menu-model";

const ownsDom = !GlobalRegistrator.isRegistered;
if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" });
await import("lexical");
await import("@lexical/react/LexicalComposer.js");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterAll(async () => { if (ownsDom) await GlobalRegistrator.unregister(); });

test("agent menu scopes sections without changing desktop defaults", () => {
  const input = { view: { kind: "root" } as const, query: "", recentIds: [], skills: [], connectors: [], plugins: [], agents: [], commands: [], files: [] };
  const sections = (model: ReturnType<typeof buildPlusMenuModel>) => model.groups.flatMap(group => group.items.flatMap(item => item.kind === "section" ? [item.section] : []));
  expect(sections(buildPlusMenuModel(input))).toEqual(["skills", "connectors"]);
  expect(sections(buildPlusMenuModel({ ...input, sections: ["skills", "connectors"] }))).toEqual(["skills", "connectors"]);
});
