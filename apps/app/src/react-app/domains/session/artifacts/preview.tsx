/** @jsxImportSource react */
import { useEffect, useMemo, useRef, useState } from "react";
import type * as React from "react";
import { Loader2 } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { MarkdownBlock } from "../surface/markdown";
import { fencedPage, leadsTo, needsTheWeb } from "./fenced-page";
import "./markdown-preview.css";

interface PreviewLoadingProps extends React.ComponentProps<"div"> {}

export function PreviewLoading({ className, ...props }: PreviewLoadingProps) {
  return (
    <div className={cn("flex h-full items-center justify-center text-muted-foreground", className)} {...props}>
      <Loader2 className="size-4 animate-spin" />
    </div>
  );
}

export function OfficePreviewLoading() {
  return (
    <div role="status" aria-label={t("artifact.office_loading")} className="space-y-3 p-4">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

interface PreviewErrorProps extends React.ComponentProps<"div"> {
  message: string;
}

export function PreviewError({ message, className, ...props }: PreviewErrorProps) {
  return <div className={cn("p-4 text-sm text-muted-foreground", className)} {...props}>{message}</div>;
}

interface PlainTextProps extends React.ComponentProps<"pre"> {
  content: string;
}

export function PlainText({ content, className, ...props }: PlainTextProps) {
  return <pre className={cn("h-full overflow-auto p-4 text-xs leading-5 text-foreground whitespace-pre-wrap", className)} {...props}>{content}</pre>;
}

interface MarkdownPreviewProps extends React.ComponentProps<"div"> {
  content: string;
  mermaidSource?: boolean;
}

function mermaidSourceMarkdown(content: string) {
  let longestBacktickRun = 2;
  let currentBacktickRun = 0;
  for (const character of content) {
    currentBacktickRun = character === "`" ? currentBacktickRun + 1 : 0;
    if (currentBacktickRun > longestBacktickRun) longestBacktickRun = currentBacktickRun;
  }
  const fence = "`".repeat(longestBacktickRun + 1);
  return `${fence}mermaid\n${content}\n${fence}`;
}

export function MarkdownPreview({ content, mermaidSource = false, className, ...props }: MarkdownPreviewProps) {
  return (
    <div
      data-jidai-markdown-preview=""
      data-jidai-mermaid-artifact={mermaidSource ? "" : undefined}
      className={cn("h-full overflow-auto p-4", className)}
      {...props}
    >
      <MarkdownBlock text={mermaidSource ? mermaidSourceMarkdown(content) : content} />
    </div>
  );
}

interface TextHTMLPreviewProps {
  type: "text";
  title: string;
  content: string;
}

interface BinaryHTMLPreviewProps {
  type: "binary";
  title: string;
  url: string;
}

type HTMLPreviewProps = { className?: string } & (TextHTMLPreviewProps | BinaryHTMLPreviewProps);

export const HTML_PREVIEW_SANDBOX = "allow-scripts";

export function HTMLPreview({ className, ...props }: HTMLPreviewProps) {
  const content = props.type === "text" ? props.content : null;
  const page = useMemo(() => content === null ? null : fencedPage(content), [content]);
  const lacks = useMemo(() => content !== null && needsTheWeb(content), [content]);
  const frame = cn("h-full w-full border-0", className);
  // A link in the page isn't followed by itself: its address can carry something along, so the person sees all of it first.
  const [leads, setLeads] = useState<string | null>(null);
  useEffect(() => setLeads(null), [content]);
  const view = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      const address = event.source && event.source === view.current?.contentWindow ? leadsTo(event.data) : null;
      if (address) setLeads(address);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  // What isn't text can't be given rules of its own, so nothing in it runs.
  if (props.type === "binary") return <iframe src={props.url} title={props.title} className={frame} sandbox="" />;
  return (
    <div className="flex h-full flex-col">
      {lacks ? <p data-jidai-preview-lacks="" className="shrink-0 border-b border-border px-4 py-2 text-[13px] leading-[19px] text-muted-foreground">{t("artifact.html_needs_web")}</p> : null}
      {leads ? (
        <div data-jidai-preview-link="" className="flex shrink-0 items-start gap-3 border-b border-border px-4 py-2 text-[13px] leading-[19px]">
          <p className="max-h-24 min-w-0 flex-1 overflow-y-auto wrap-anywhere">{t("artifact.html_link", { address: leads })}</p>
          <Button size="xs" variant="outline" onClick={() => { window.open(leads, "_blank"); setLeads(null); }}>{t("artifact.html_link_open")}</Button>
          <Button size="xs" variant="ghost" onClick={() => setLeads(null)}>{t("common.close")}</Button>
        </div>
      ) : null}
      <iframe ref={view} srcDoc={page ?? ""} title={props.title} className={cn(frame, "min-h-0 flex-1")} sandbox={HTML_PREVIEW_SANDBOX} />
    </div>
  );
}

interface PdfPreviewProps {
  url: string;
  title: string;
  className?: string;
}

export function PdfPreview({ url, title, className }: PdfPreviewProps) {
  return <embed src={url} type="application/pdf" title={title} data-testid="artifact-pdf-preview" className={cn("h-full w-full border-0", className)} />;
}

interface ImagePreviewProps extends React.ComponentProps<"div"> {
  src: string;
  alt: string;
}

export function ImagePreview({ src, alt, className, ...props }: ImagePreviewProps) {
  return (
    <div className={cn("flex h-full items-center justify-center overflow-auto bg-muted/30 p-3", className)} {...props}>
      <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
    </div>
  );
}

interface PreviewUnavailableProps extends React.ComponentProps<"div"> {}

export function PreviewUnavailable({ className, ...props }: PreviewUnavailableProps) {
  return <div className={cn("p-4 text-sm text-muted-foreground", className)} {...props}>Preview unavailable. Open externally to view this file.</div>;
}
