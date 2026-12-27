import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const ownsDom = !GlobalRegistrator.isRegistered;
if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" });
const actEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  if (ownsDom) await GlobalRegistrator.unregister();
});

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { TooltipProvider } = await import("../src/components/ui/tooltip");
const { SessionHeaderOrigin } = await import("../src/react-app/domains/session/chat/session-header-origin");

const origins = [
  { local: true, connected: true, origin: "local", icon: "[data-icon-name='Monitor']", label: "Runs on this computer · Connected" },
  { local: false, connected: false, origin: "remote", icon: "[data-icon-name='Cloud']", label: "Runs remotely · Not connected" },
];

test.each(origins)("the $origin origin says where the chat runs", async (fixture) => {
  const { local, connected, origin, icon, label } = fixture;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const originIcon = () => host.querySelector<HTMLElement>(`[data-session-header-origin="${origin}"]`);
  try {
    await act(async () => {
      root.render(<TooltipProvider><SessionHeaderOrigin local={local} connected={connected} /></TooltipProvider>);
    });
    const trigger = originIcon();
    if (!trigger) throw new Error("Missing origin icon");
    expect(trigger.querySelector(icon)).not.toBeNull();
    await act(async () => {
      trigger.dispatchEvent(new MouseEvent("mouseenter"));
    });
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe(label);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
