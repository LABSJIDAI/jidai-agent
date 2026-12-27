/** @jsxImportSource react */
import * as React from "react";
import { ArrowLeft, ArrowRight, FileCode, FileImage, FileSpreadsheet, FileText, Globe, Puzzle } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import { cn, formatFileSize } from "@/lib/utils";
import { formatRelativeTime } from "@/app/utils";
import type { OpenTarget, OpenTargetPreview } from "../artifacts/open-target";

import type { EmptyPanelView } from "./files-rail";

export type PanelEmptyActions = {
  onOpenBrowser?: () => void;
  onOpenFiles: () => void;
  onOpenExtensions?: () => void;
};

export function handlePanelEscape(key: string, onClose: () => void) {
  if (key !== "Escape") return false;
  onClose();
  return true;
}

type PanelDestination = {
  id: "browser" | "files" | "extensions";
  label: string;
  description: string;
  icon: React.ReactNode;
  activate: () => void;
};

export function getPanelDestinations(actions: PanelEmptyActions): PanelDestination[] {
  const destinations: PanelDestination[] = [];

  if (actions.onOpenBrowser) {
    destinations.push({
      id: "browser",
      label: "Browser",
      description: "A browser of its own, that you and Jidai both use.",
      icon: <Globe aria-hidden="true" />,
      activate: actions.onOpenBrowser,
    });
  }

  destinations.push({
    id: "files",
    label: "Files",
    description: "What was made or used in this conversation.",
    icon: <FileText aria-hidden="true" />,
    activate: actions.onOpenFiles,
  });

  if (actions.onOpenExtensions) {
    destinations.push({
      id: "extensions",
      label: "Abilities",
      description: "What Jidai can use, and what you can connect.",
      icon: <Puzzle aria-hidden="true" />,
      activate: actions.onOpenExtensions,
    });
  }

  return destinations;
}

function fileIcon(preview: OpenTargetPreview) {
  if (preview === "sheet") return <FileSpreadsheet aria-hidden="true" />;
  if (preview === "code" || preview === "html") return <FileCode aria-hidden="true" />;
  if (preview === "image") return <FileImage aria-hidden="true" />;
  if (preview === "browser" || preview === "external") return <Globe aria-hidden="true" />;
  return <FileText aria-hidden="true" />;
}

function fileDetails(target: OpenTarget) {
  const parts = [target.kind === "url" ? target.value : target.value.split("/").slice(0, -1).join("/") || target.value];
  if (target.size !== undefined) parts.push(formatFileSize(target.size));
  if (target.updatedAt !== undefined) parts.push(formatRelativeTime(target.updatedAt));
  return parts.join(" · ");
}

function FileRowContents({ target }: { target: OpenTarget }) {
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-foreground/[.06] text-muted-foreground [&_svg]:size-4 [&_svg]:stroke-[1.5]">
        {fileIcon(target.preview)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground">{target.name}</span>
        <span className="block truncate font-mono text-xs text-muted-foreground">{fileDetails(target)}</span>
      </span>
      <span className="shrink-0 text-xs font-medium text-foreground">Open</span>
    </>
  );
}

function FileSection({ title, description, files, onOpenFile }: {
  title: string;
  description: string;
  files: OpenTarget[];
  onOpenFile: (target: OpenTarget) => void;
}) {
  return (
    <section className="mt-6 first:mt-0">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <span className="shrink-0 text-xs text-muted-foreground">{files.length === 1 ? "1 file" : `${files.length} files`}</span>
      </div>
      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{description}</p>
      <div className="mt-2 overflow-hidden">
        {files.map((target) => (
          <button
            key={target.id}
            type="button"
            className="flex w-full items-center gap-3 border-b border-border/60 px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
            onClick={() => onOpenFile(target)}
          >
            <FileRowContents target={target} />
          </button>
        ))}
      </div>
    </section>
  );
}

function CompactFiles({ files, onOpenFile, onBack, workspaceTree }: {
  files: OpenTarget[];
  onOpenFile?: (target: OpenTarget) => void;
  onBack: () => void;
  workspaceTree?: React.ReactNode;
}) {
  const sessionFiles = files.filter((target) => target.fileScope !== "workspace");
  const workspaceFiles = files.filter((target) => target.fileScope === "workspace");
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-6 pt-3">
      <Button variant="ghost" size="xs" className="-ms-2 w-fit gap-1.5 text-muted-foreground" onClick={onBack}>
        <ArrowLeft />
        Back
      </Button>
      <h2 className="mt-4 text-lg font-semibold text-foreground">Files</h2>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        What Jidai made or used in this conversation.
      </p>
      <div className="mt-6">
        {files.length > 0 && onOpenFile ? (
          <>
            {sessionFiles.length > 0 ? (
              <FileSection title="In this conversation" description="Made or changed here." files={sessionFiles} onOpenFile={onOpenFile} />
            ) : null}
            {workspaceFiles.length > 0 ? (
              <FileSection title="In your folder" description="Mentioned here, and already in your folder." files={workspaceFiles} onOpenFile={onOpenFile} />
            ) : null}
          </>
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-3 py-4">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">
              <FileText aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm text-foreground">No files from this conversation yet</span>
              <span className="block text-xs text-muted-foreground">What Jidai makes or changes shows up here.</span>
            </span>
          </div>
        )}
        {workspaceTree ? (
          <section className="mt-6">
            <h3 className="text-sm font-medium text-foreground">Working folder</h3>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">Everything in the folder this conversation works in, but for hidden files.</p>
            <div className="mt-3">{workspaceTree}</div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

export function PanelEmpty({
  view,
  onShowChooser,
  onOpenBrowser,
  onOpenFiles,
  onOpenExtensions,
  onOpenFile,
  files = [],
  compact = false,
  workspaceTree,
}: PanelEmptyActions & {
  view: EmptyPanelView;
  onShowChooser: () => void;
  compact?: boolean;
  workspaceTree?: React.ReactNode;
  files?: OpenTarget[];
  onOpenFile?: (target: OpenTarget) => void;
}) {
  const [compactFilesOpen, setCompactFilesOpen] = React.useState(false);

  if (compact && (compactFilesOpen || view === "files")) {
    return (
      <CompactFiles
        files={files}
        onOpenFile={onOpenFile}
        workspaceTree={workspaceTree}
        onBack={() => {
          setCompactFilesOpen(false);
          onShowChooser();
        }}
      />
    );
  }

  if (view === "files") {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6">
        <Button
          variant="ghost"
          size="sm"
          className="mb-6 w-fit gap-2"
          onClick={onShowChooser}
        >
          <ArrowLeft />
          Back
        </Button>
        <div className="m-auto max-w-sm text-center">
          <span className="mx-auto mb-4 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <FileText aria-hidden="true" />
          </span>
          <h2 className="text-base font-medium text-foreground">No files or artifacts yet</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Files and artifacts created in this conversation will appear here automatically.
          </p>
        </div>
      </div>
    );
  }

  const destinations = getPanelDestinations({ onOpenBrowser, onOpenFiles: compact ? () => setCompactFilesOpen(true) : onOpenFiles, onOpenExtensions });

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-6 pt-3">
      <h2 className="px-2.5 pb-1 text-[13px] font-medium text-muted-foreground">Beside the conversation</h2>
      <div aria-label="Panel destinations">
        {[...destinations.filter((item) => item.id === "files"), ...destinations.filter((item) => item.id !== "files")].map((item) => (
          <button key={item.id} type="button" onClick={() => item.activate()}
            className="flex w-full items-center gap-4 rounded-[13px] px-2.5 py-2.5 text-left transition-colors hover:bg-foreground/[.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="shrink-0 text-muted-foreground [&_svg]:size-[18px]">{item.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium leading-[22px] text-foreground">{item.label}</span>
              <span className="block text-[14px] leading-[20px] text-muted-foreground">{item.description}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
