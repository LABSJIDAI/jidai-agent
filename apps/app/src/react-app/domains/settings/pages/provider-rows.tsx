import type { ReactNode } from "react";
import { Lock } from "@/brand/icons";
import { cn } from "@/lib/utils";
import type { LocalProviderEngineState } from "../../connections/provider-auth/local-provider-engine-state";
import type { ProviderCredentialHealth } from "../../connections/provider-auth/credential-health";
import { ProviderIcon } from "../../../design-system/provider-icon";
import { resolveExtensionIconSrc } from "@/react-app/design-system/extension-icon-src";

export function cleanProviderSlug(id: string | null | undefined): string | undefined {
  const slug = id?.trim().toLowerCase();
  if (!slug || /^(ipr|lpr)_/.test(slug) || /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(slug)) {
    return undefined;
  }
  return slug;
}

export type ProviderStatusTone = "ready" | "attention" | "neutral" | "locked" | "error";

export function ProviderTile({ providerId, name, size = "md" }: { providerId: string; name?: string; size?: "sm" | "md" }) {
  const filled = providerId === "jidai";
  return (
    <div className={cn(
      "flex shrink-0 items-center justify-center overflow-hidden border shadow-sm",
      size === "md" ? "size-10 rounded-xl" : "size-9 rounded-[11px]",
      filled ? "border-transparent bg-dls-text text-dls-surface" : "border-dls-border bg-dls-surface text-dls-text",
    )}>
      {filled
        ? <img src={resolveExtensionIconSrc("/jidai-mark.svg")} alt="" className={cn("brightness-0 invert dark:invert-0", size === "md" ? "size-5" : "size-[18px]")} />
        : <ProviderIcon providerId={providerId} providerName={name} size={size === "md" ? 20 : 18} />}
    </div>
  );
}

export function ProviderStatus({ tone, children }: { tone: ProviderStatusTone; children: ReactNode }) {
  if (tone === "attention") {
    return <span className="rounded-full bg-amber-3 px-2 py-0.5 text-xs font-medium text-amber-11">{children}</span>;
  }
  if (tone === "locked") {
    return <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Lock aria-hidden className="size-3" />{children}</span>;
  }
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 text-xs",
      tone === "ready" ? "text-green-11" : tone === "error" ? "text-red-11" : "text-muted-foreground",
    )}>
      <span aria-hidden className={cn(
        "size-1.5 rounded-full",
        tone === "ready" ? "bg-green-9" : tone === "error" ? "bg-red-9" : "bg-gray-8",
      )} />
      {children}
    </span>
  );
}

export function CredentialHealthStatus({ health }: { health: ProviderCredentialHealth }) {
  if (health === "rejected") return <ProviderStatus tone="attention">Key not accepted</ProviderStatus>;
  if (health === "unverified") return <ProviderStatus tone="neutral">Not checked yet</ProviderStatus>;
  return <ProviderStatus tone="ready">Ready to use</ProviderStatus>;
}

export function LocalProviderStatus({ state, credentialHealth }: { state?: LocalProviderEngineState; credentialHealth?: ProviderCredentialHealth }) {
  if (state === "managed_by_organization") return <ProviderStatus tone="locked">Your organization manages AI providers</ProviderStatus>;
  if (state === "not_on_engine") return <ProviderStatus tone="neutral">Not available on the new engine yet</ProviderStatus>;
  if (credentialHealth) return <CredentialHealthStatus health={credentialHealth} />;
  return <ProviderStatus tone="ready">Ready to use</ProviderStatus>;
}

export function ProviderMeta({ id, parts }: { id?: string; parts: ReadonlyArray<string | null | undefined | false> }) {
  const rest = parts.filter((part): part is string => typeof part === "string" && part.trim().length > 0);
  return (
    <div className="truncate text-xs text-muted-foreground">
      {id ? <span className="font-mono">{id}</span> : null}
      {rest.length ? `${id ? " · " : ""}${rest.join(" · ")}` : null}
    </div>
  );
}

export function ProviderList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-2xl border border-dls-border bg-dls-surface divide-y divide-dls-border", className)}>{children}</div>;
}

export function ProviderRow(props: {
  tile: ReactNode;
  name: string;
  status?: ReactNode;
  meta: ReactNode;
  actions?: ReactNode;
  className?: string;
  testId?: string;
  scope?: "device" | "organization";
}) {
  return (
    <div className={cn("flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", props.className)} data-testid={props.testId} data-provider-scope={props.scope}>
      <div className="flex min-w-0 flex-1 basis-44 items-center gap-3">
        {props.tile}
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium text-dls-text">{props.name}</span>
            {props.status}
          </div>
          {props.meta}
        </div>
      </div>
      {props.actions ? <div className="ml-auto flex shrink-0 items-center gap-1">{props.actions}</div> : null}
    </div>
  );
}

export function ProviderSectionLabel({ id, count, children }: { id?: string; count?: number; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      <span id={id}>{children}</span>
      {count !== undefined ? <span className="tabular-nums">{count}</span> : null}
    </div>
  );
}
