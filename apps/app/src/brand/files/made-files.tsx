/** @jsxImportSource react */
import type { UIMessage } from "ai";

import { FileImage, FileText, Globe, Table2, type LucideIcon } from "@/brand/icons";
import { t } from "@/i18n";
import { codeModeCallsWithResults } from "@/lib/remote-thread-starts";
import { useOpenTargets } from "@/lib/target-provider";
import { deriveSessionFileEvidence, isWriteTool, openTargetVerification, type OpenTarget } from "@/react-app/domains/session/artifacts/open-target";
import { openTargetForHref } from "@/react-app/domains/session/artifacts/resolve-open-target";

const MOST = 6;

/** The files an answer wrote, each once, in the order it wrote them. What it only read or ran isn't among them. */
export function writtenIn(messages: UIMessage[]): OpenTarget[] {
  const wrote = messages.map((message): UIMessage => ({
    ...message,
    parts: message.role !== "assistant" ? [] : message.parts
      .flatMap((part) => part.type === "dynamic-tool" ? codeModeCallsWithResults(part) ?? [part] : [])
      .filter((part) => isWriteTool(part.toolName)),
  }));
  return deriveSessionFileEvidence(wrote).filter(({ value }) => !value.split("/").some((name) => name.startsWith(".") && name !== "." && name !== ".."));
}

function look(target: OpenTarget): LucideIcon {
  if (target.preview === "sheet") return Table2;
  if (target.preview === "image") return FileImage;
  if (target.preview === "html") return Globe;
  return FileText;
}

/** Below an answer: what it made, to be opened from there. */
export function MadeFiles({ messages }: { messages: UIMessage[] }) {
  const { openTargets, onOpenTarget, workspaceRoot } = useOpenTargets();
  if (!onOpenTarget) return null;
  const files = writtenIn(messages)
    .map((target) => openTargetForHref(target.value, openTargets, workspaceRoot) ?? target)
    .filter((target) => openTargetVerification(target) !== "verified-missing");
  if (!files.length) return null;
  return (
    <div data-made-files="" className="mx-auto flex w-full max-w-3xl flex-wrap gap-2 px-2 pt-1 md:px-10">
      {files.slice(0, MOST).map((target) => {
        const Icon = look(target);
        return (
          <button key={target.id} type="button" title={target.value} aria-label={t("files.open", { name: target.name })} onClick={() => onOpenTarget(target)}
            className="flex h-9 min-w-0 max-w-72 items-center gap-2 rounded-[10px] border border-border bg-background px-3 text-[14px] text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{target.name}</span>
          </button>
        );
      })}
      {files.length > MOST ? <span className="self-center text-[13px] text-muted-foreground">{t("files.more", { count: files.length - MOST })}</span> : null}
    </div>
  );
}
