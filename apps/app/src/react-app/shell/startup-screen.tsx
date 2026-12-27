/** @jsxImportSource react */
import { use, type ReactNode } from "react";
import { Footprint } from "@/brand/dotted";

export function StartupScreen({ message = "Starting Jidai" }: { message?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center text-sm">
        <Footprint waiting className="h-11 w-13 text-[var(--lamp)]" />
        <p role="status" aria-live="polite" className="sr-only">{message}</p>
        <button type="button" className="mt-4 text-muted-foreground opacity-0 transition-opacity delay-[8s] starting:opacity-0 focus-visible:opacity-100" onClick={() => window.location.reload()}>Reload</button>
      </div>
    </div>
  );
}

export function StartupApp({ startup }: { startup: Promise<ReactNode> }) {
  return use(startup);
}
