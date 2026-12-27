/** @jsxImportSource react */
import { CheckCircle2, ChevronLeft, ExternalLink, Loader2, MessageCircle } from "@/brand/icons";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollAreaViewport } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";
import {
  extensionTaxonomyLabel,
  type ExtensionTaxonomy,
} from "../domains/settings/extension-taxonomy";
import { MarkdownBlock } from "../domains/session/surface/markdown";
import { resolveExtensionIconUrl } from "./extension-icon-src";
import { LibraryBreadcrumbs, type LibraryBreadcrumb } from "./library-breadcrumbs";

export type ExtensionDetailModalProps = {
  open: boolean;
  onClose: () => void;
  name: string;
  description: string;
  iconSlug?: string;
  iconSrc?: string;
  taxonomy?: ExtensionTaxonomy;
  connected?: boolean;
  connectedLabel?: string;
  disconnectedLabel?: string;
  connecting?: boolean;
  hidden?: boolean;
  preview?: boolean;
  errorInfo?: string | null;
  url?: string;
  setupInstructions?: string;
  resourceLabels?: string[];
  contributionLabels?: string[];
  oauth?: boolean;
  path?: string;
  trigger?: string;
  triggers?: string[];
  triggerHint?: string;
  sourceLabel?: string;
  openFileLabel?: string;
  facts?: Array<{ label: string; value: string }>;
  onReveal?: () => void;
  contentPreview?: string;
  onConnect?: () => void;
  onChat?: () => void;
  onUninstall?: () => void;
  onHide?: () => void;
  onShow?: () => void;
  configSlot?: React.ReactNode;
  showEnablementCard?: boolean;
  size?: "default" | "wide";
  presentation?: "dialog" | "page";
  backLabel?: string;
  breadcrumbs?: LibraryBreadcrumb[];
};

const taxonomyDesc: Record<ExtensionTaxonomy, string> = {
  app: "Runs on this device and gives your agent tools it can use here.",
  connection: "An account your agent can act in, once it is signed in.",
  mcp: "Connects as a Model Context Protocol server, giving your agent access to external tools and data.",
  skill: "A reusable workflow that your agent can execute on demand.",
  command: "A slash command the composer can run in this folder.",
  agent: "A named agent the composer can run a conversation as.",
  plugin: "Extends Jidai with additional capabilities managed by your organization.",
  model: "AI models your organization lets you use.",
};

function stripSkillFrontmatter(content: string): string {
  let text = content;

  const fencedMatch = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (fencedMatch) {
    text = text.slice(fencedMatch[0].length);
  } else {
    const lines = text.split("\n");
    let startIndex = 0;

    while (startIndex < lines.length && !lines[startIndex].trim()) {
      startIndex++;
    }

    while (startIndex < lines.length) {
      const line = lines[startIndex].trim();
      if (/^[a-zA-Z_-]+\s*:/.test(line) && !line.startsWith("#")) {
        startIndex++;
      } else {
        break;
      }
    }

    if (startIndex > 0) {
      text = lines.slice(startIndex).join("\n");
    }
  }

  return text.trim();
}

export function ExtensionDetailModal({
  open,
  onClose,
  name,
  description,
  iconSlug,
  iconSrc,
  taxonomy = "mcp",
  connected = false,
  connectedLabel,
  disconnectedLabel,
  connecting = false,
  hidden = false,
  preview = false,
  errorInfo = null,
  url,
  setupInstructions,
  resourceLabels = [],
  contributionLabels = [],
  oauth,
  path,
  trigger,
  triggers,
  triggerHint,
  sourceLabel,
  openFileLabel,
  facts = [],
  contentPreview,
  onReveal,
  onConnect,
  onChat,
  onUninstall,
  onHide,
  onShow,
  configSlot,
  showEnablementCard = true,
  size = "default",
  presentation = "dialog",
  backLabel = "Abilities",
  breadcrumbs,
}: ExtensionDetailModalProps) {
  "use memo";
  const resolvedIconSrc = resolveExtensionIconUrl({ iconSrc, iconSlug, serviceUrl: url });

  if (!open) return null;

  const composerCapability = taxonomy === "skill" || taxonomy === "command" || taxonomy === "agent";
  const triggerRows = (triggers && triggers.length > 0)
    ? triggers
    : trigger
      ? [trigger]
      : [];
  const instructionBody = contentPreview ? stripSkillFrontmatter(contentPreview) : "";

  const taxonomyPills = (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
        {extensionTaxonomyLabel(taxonomy)}
      </span>
      {connected ? (
        <span className="flex items-center gap-1 rounded-md bg-green-3 px-2 py-0.5 text-[10px] font-medium text-green-11">
          <CheckCircle2 size={10} strokeWidth={3} />
          {t("extensions.detail_ready")}
        </span>
      ) : null}
      {preview ? (
        <span className="rounded-md bg-blue-3 px-1.5 py-0.5 text-[10px] font-medium text-blue-11">
          Preview
        </span>
      ) : null}
    </div>
  );

  const header = (
    <div className="flex min-w-0 items-start gap-4">
      <div className="relative shrink-0">
        <div
          className="flex size-10 items-center justify-center rounded-lg border border-dls-border bg-dls-hover"
        >
          {resolvedIconSrc ? (
            <div className="flex size-8 items-center justify-center rounded-md bg-white">
              <img src={resolvedIconSrc} alt="" width={20} height={20} loading="lazy" style={{ display: "block" }} />
            </div>
          ) : <span className="text-lg font-medium text-muted-foreground" aria-hidden>{name.trim().charAt(0).toUpperCase()}</span>}
        </div>
      </div>

      <div className="min-w-0 flex flex-1 flex-col gap-1 justify-center self-stretch">
        {presentation === "page" ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight text-foreground">{name}</h2>
              <span className="text-[13px] font-normal text-muted-foreground" data-library-detail-state>{connected ? t("extensions.detail_ready") : taxonomy === "agent" && disconnectedLabel ? disconnectedLabel : oauth ? "Sign in" : "Set up"}</span>
            </div>
          </>
        ) : (
          <>
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2">
              {taxonomyPills}
            </DialogDescription>
          </>
        )}
      </div>
      {onChat ? (
        <div className="flex shrink-0 items-center gap-2">
          {onChat ? (
            <Button size="sm" onClick={onChat}>
              <MessageCircle data-icon="inline-start" />
              {t("extensions.detail_chat")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const body = (
    <div className="space-y-5 px-px">
      {presentation === "page" ? <Table><TableBody>
        {description ? <TableRow><TableCell className="w-24 text-muted-foreground">About</TableCell><TableCell className="whitespace-normal text-[13px]">{description}</TableCell></TableRow> : null}
        {composerCapability ? <TableRow><TableCell className="text-muted-foreground">Type</TableCell><TableCell>{extensionTaxonomyLabel(taxonomy)}</TableCell></TableRow> : null}
        {preview ? <TableRow><TableCell className="text-muted-foreground">Release</TableCell><TableCell>Preview</TableCell></TableRow> : null}
      </TableBody></Table> : null}
      {presentation === "page" && sourceLabel ? <details className="text-[13px] text-muted-foreground"><summary>Technical details</summary><p className="mt-2 break-all font-mono text-xs">{sourceLabel}</p></details> : null}
      {presentation !== "page" ? (
        <div className="text-sm leading-relaxed text-card-foreground">
          {description}
        </div>
      ) : null}
      {composerCapability && presentation !== "page" && sourceLabel ? (
        <p className="text-xs text-muted-foreground">{sourceLabel}</p>
      ) : null}

      {errorInfo ? (
        <div role="alert" className="rounded-lg border border-red-6 bg-red-2 px-3 py-2 text-sm text-red-11">
          {errorInfo}
        </div>
      ) : null}

      {setupInstructions ? (
        <Card variant="outline" size="sm">
          <CardHeader>
            <CardTitle>Setup</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm leading-relaxed text-muted-foreground">
              {setupInstructions}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {resourceLabels.length > 0 || contributionLabels.length > 0 ? (
        <Card variant="outline" size="sm">
          <CardHeader>
            <CardTitle>Extension manifest</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 text-sm">
              {resourceLabels.length > 0 ? (
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Resources</div>
                  <div className="flex flex-wrap gap-1.5">
                    {resourceLabels.map((label) => (
                      <span key={label} className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">{label}</span>
                    ))}
                  </div>
                </div>
              ) : null}
              {contributionLabels.length > 0 ? (
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Contributions</div>
                  <div className="flex flex-wrap gap-1.5">
                    {contributionLabels.map((label) => (
                      <span key={label} className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground">{label}</span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {composerCapability && triggerRows.length > 0 ? (
        <Card variant="outline" size="sm" className="overflow-hidden py-0">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="text-sm font-semibold text-card-foreground">{t("extensions.detail_triggers")}</div>
            {triggerHint ? (
              <div className="text-xs text-muted-foreground">{triggerHint}</div>
            ) : null}
          </div>
          <div>
            {triggerRows.map((row, index) => (
              <div
                key={`${row}:${index}`}
                className={cn(
                  "px-4 py-2.5 text-[13px] leading-5 text-muted-foreground",
                  index < triggerRows.length - 1 ? "border-b border-border" : "",
                )}
              >
                {row}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {composerCapability && facts.length > 0 ? (
        <Card variant="outline" size="sm">
          <CardHeader>
            <CardTitle>{t("extensions.detail_how_it_runs")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {facts.map((fact) => (
                <div key={fact.label} className="flex items-center justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">{fact.label}</span>
                  <span className="truncate font-medium text-card-foreground">{fact.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {composerCapability && instructionBody ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <div className="text-sm font-semibold text-foreground">
              {t("extensions.detail_instructions")}
            </div>
          </div>
          <div className="text-sm leading-relaxed text-foreground">
            <MarkdownBlock text={instructionBody} />
          </div>
          {onReveal ? (
            <Button variant="link" size="xs" className="h-auto w-fit px-0" onClick={onReveal}>
              {openFileLabel ?? t("extensions.detail_open_file")}
              <ExternalLink data-icon="inline-end" />
            </Button>
          ) : null}
        </div>
      ) : null}

      {!composerCapability ? (
        <Card variant="outline" size="sm">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Type</span>
                <span className="font-medium text-card-foreground">{extensionTaxonomyLabel(taxonomy)}</span>
              </div>

              {url ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Endpoint</span>
                  <span className="flex items-center gap-1.5 truncate font-mono text-xs text-card-foreground">
                    {url.replace(/^https?:\/\//, "").slice(0, 40)}
                    <ExternalLink size={10} className="shrink-0 text-muted-foreground" />
                  </span>
                </div>
              ) : null}

              {path && onReveal ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Location</span>
                  <Button
                    variant="link"
                    size="xs"
                    onClick={onReveal}
                  >
                    Reveal in Finder
                    <ExternalLink data-icon="inline-end" />
                  </Button>
                </div>
              ) : null}

              {oauth ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Authentication</span>
                  <span className="font-medium text-card-foreground">OAuth required</span>
                </div>
              ) : null}

              {facts.map((fact) => (
                <div key={fact.label} className="flex items-center justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">{fact.label}</span>
                  <span className="truncate font-medium text-card-foreground">{fact.value}</span>
                </div>
              ))}

              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Status</span>
                <span className={cn("font-medium", connected ? "text-green-11" : "text-muted-foreground")}>
                  {connected
                    ? connectedLabel ?? (taxonomy === "plugin" ? "Installed" : "Connected")
                    : connecting
                      ? "Connecting..."
                      : disconnectedLabel ?? (taxonomy === "plugin" ? "Not installed" : "Not connected")}
                </span>
              </div>

              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Visibility</span>
                <span className="font-medium text-card-foreground">{hidden ? "Hidden" : "Shown"}</span>
              </div>

              {preview ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Release stage</span>
                  <span className="font-medium text-blue-11">Preview</span>
                </div>
              ) : null}

            </div>
          </CardContent>
        </Card>
      ) : null}

      {showEnablementCard && !composerCapability ? (
        <Card variant="outline" size="sm">
          <CardHeader>
            <CardTitle>What this enables</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm leading-relaxed text-muted-foreground">
              {taxonomyDesc[taxonomy]}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {configSlot}
    </div>
  );

  const footerActions = (
    <>
      <div className="flex flex-wrap gap-2">
        {hidden && onShow ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onShow();
              onClose();
            }}
          >
            Show
          </Button>
        ) : !hidden && onHide ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onHide();
              onClose();
            }}
          >
            Hide
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {presentation === "dialog" ? (
          <DialogClose render={<Button variant="outline" />}>
            Close
          </DialogClose>
        ) : (
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        )}
        {connected && onUninstall ? (
          <Button
            variant="destructive"
            size="sm"
            disabled={connecting}
            onClick={() => {
              onUninstall();
              onClose();
            }}
          >
            {(taxonomy === "connection" || taxonomy === "mcp" ? t("extensions.detail_disconnect") : t("extensions.detail_remove"))}
          </Button>
        ) : null}
        {!connected && onConnect ? (
          <Button
            onClick={onConnect}
            disabled={connecting}
          >
            {connecting ? (
              <>
                <Loader2 data-icon="inline-start" className="animate-spin" />
                Connecting...
              </>
            ) : (
              "Connect"
            )}
          </Button>
        ) : null}
      </div>
    </>
  );

  if (presentation === "page") {
    return (
      <div data-extension-detail-page className="mx-auto flex w-full max-w-3xl flex-col gap-6 animate-in fade-in duration-300">
        {breadcrumbs ? (
          <LibraryBreadcrumbs items={[...breadcrumbs, { label: name }]} />
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 w-fit gap-1 px-2 text-muted-foreground"
            onClick={onClose}
          >
            <ChevronLeft size={16} />
            {backLabel}
          </Button>
        )}
        {header}
        <div className="min-h-0 flex-1">
          {body}
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {footerActions}
        </div>
      </div>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        className={cn(
          "flex max-h-[90vh] min-h-0 w-full flex-col overflow-hidden",
          size === "wide" ? "max-w-3xl sm:max-w-3xl" : "max-w-xl sm:max-w-xl",
        )}
      >
        <DialogHeader>
          {header}
        </DialogHeader>

        <ScrollArea className="flex min-h-0 flex-1 flex-col">
          <ScrollAreaViewport className="min-h-0 flex-1 h-auto!">
            {body}
          </ScrollAreaViewport>
        </ScrollArea>

        <DialogFooter className="shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {footerActions}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
