import { jidaiConfigDir } from "@jidai/paths";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { askMac, changePersonal, hasMac, MAC_APPS, MacTrouble, macWay, readAbout, readPersonal, setAbout, type MacApp } from "../personal.js";
import { addRoute, type Route } from "./registry.js";

const change = z.object({ about: z.string().max(200_000).optional(), learn: z.boolean().optional() }).strict();
const appOf = (name: string | undefined): MacApp => {
  const app = MAC_APPS.find((one) => one === name);
  if (!app) throw new ApiError(404, "unknown_app", "Jidai doesn't know that program.");
  return app;
};

/** What Jidai knows about the person, and Mail and Calendar of this Mac. Only the window itself may ask. */
export function registerPersonalRoutes(routes: Route[], dir = jidaiConfigDir()) {
  const state = () => Response.json({ ...readPersonal(dir), about: readAbout(dir).join("\n"), mac: hasMac() }, { headers: { "Cache-Control": "no-store" } });
  addRoute(routes, "GET", "/personal", "host", async () => state());
  addRoute(routes, "PUT", "/personal", "host", async ({ request }) => {
    const said = change.safeParse(await request.json().catch(() => null));
    if (!said.success) throw new ApiError(400, "invalid_personal", "That can't be kept.");
    if (said.data.about !== undefined) setAbout(dir, said.data.about);
    if (said.data.learn !== undefined) changePersonal(dir, { learn: said.data.learn });
    return state();
  });
  // The first question brings up macOS's own, so that it comes now, while the person is looking, and not in the middle of a task.
  addRoute(routes, "POST", "/personal/:app/connect", "host", async ({ params }) => {
    const app = appOf(params.app);
    if (!hasMac()) throw new ApiError(409, "not_here", "That works on a Mac only.");
    try { await askMac(macWay(), app, "check"); }
    catch (error) {
      if (error instanceof MacTrouble) throw new ApiError(409, "mac_said_no", error.message);
      throw error;
    }
    changePersonal(dir, { [app]: true });
    return state();
  });
  addRoute(routes, "DELETE", "/personal/:app", "host", async ({ params }) => {
    changePersonal(dir, { [appOf(params.app)]: false });
    return state();
  });
}
