/** @jsxImportSource react */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Agent } from "@opencode-ai/sdk/v2/client";

import type { JidaiServerClient } from "@/app/lib/jidai-server";
import type { ComposerAttachment, McpServerEntry, McpStatusMap, ModelOption, ModelRef, SkillCard, SlashCommandOption } from "@/app/types";
import { t } from "@/i18n";
import { TaskRecovery } from "@/components/chat/task-recovery";
import { presentEngineSessionError, type EngineSessionErrorPresentation } from "../sync/session-error";
import type { ComposerSettingsSection } from "@/react-app/domains/settings/library";
import { ReactSessionComposer } from "@/react-app/domains/session/surface/composer/composer";
import { blockFirstSubmit, type StarterVariant } from "@/app/lib/analytics";
import { firstSubmitErrorReason } from "../sync/first-submit-error";
import { WorkspaceRunModeMenu } from "@/react-app/domains/session/surface/composer/workspace-run-mode-menu";
import { WorkspaceSandboxModePill } from "@/react-app/domains/session/surface/composer/sandbox-mode-pill";
import {
  snapshotComposerSessionState,
  persistableComposerDraftText,
  useComposerStateStore,
  type ComposerSessionState,
} from "@/react-app/domains/session/surface/composer-state-store";
import { encodeComposerMentionValue, type ComposerMentionKind } from "@/react-app/domains/session/surface/composer/mention-encoding";
import {
  createPastedTextChip,
  insertDraftToken,
  resolvePastedTextPlaceholders,
  type PastedTextChip,
  type PasteTextOptions,
} from "@/react-app/domains/session/surface/composer/pasted-text";
import { resolveAttachmentFileMetadata } from "@/react-app/domains/session/sync/attachment-file-part";
import type { NewSessionDestination } from "./new-session-destination";
import { draftHasWorkspaceFiles, draftWorkspaceChangeBlocked, newSessionDraftSlot } from "./new-session-destination";
import { useSessionManagementStore } from "../sidebar/session-management-store";
import { NewTaskDestinationMenu } from "./new-task-destination-menu";
import { clearSessionDraft, saveSessionDraft } from "../sync/draft-store";

export const MOVE_NEW_TASK_DRAFT_EVENT = "jidai:move-new-task-draft";

export type NewTaskComposerContext = {
  destination?: NewSessionDestination;
  draftSessionId?: string;
  workspaceOptions?: { id: string; label: string }[];
  onChangeDestination?: (source: NewSessionDestination, destination: NewSessionDestination, state: ComposerSessionState) => void;
  client: JidaiServerClient | null;
  workspaceId: string | null;
  draftOwnerKey?: string;
  draftScope?: string | null;
  selectedModel: ModelRef;
  modelOptions?: readonly ModelOption[];
  modelUnavailable?: boolean;
  modelUnavailableMessage?: string | null;
  modelPickerOpen: boolean;
  onModelPickerOpenChange: (open: boolean) => void;
  onModelChange: (model: ModelRef, variant?: string | null) => void;
  modelVariantLabel: string;
  modelVariant: string | null;
  modelBehaviorOptions?: { value: string | null; label: string }[];
  onModelVariantChange: (value: string | null) => void;
  agentLabel: string;
  selectedAgent: string | null;
  listAgents: () => Promise<Agent[]>;
  onSelectAgent: (agent: string | null) => void;
  listCommands: () => Promise<SlashCommandOption[]>;
  inlineSuggestions?: boolean;
  searchFiles: (query: string) => Promise<string[]>;
  onOpenSettingsSection?: (section: ComposerSettingsSection) => void;
};

export type NewTaskComposerProps = {
  firstTaskStarter?: StarterVariant;
  flush?: boolean;
  initialComposer?: ComposerSessionState;
  draft: string;
  onDraftChange: (value: string) => void;
  onRunTask: (
    resolvedDraft: string,
    attachments: ComposerAttachment[],
    handoff?: NewTaskComposerHandoff,
  ) => void | Promise<void>;
  busy: boolean;
  context: NewTaskComposerContext | null;
  sandboxModeControl?: ReactNode;
};

export type NewTaskComposerHandoff = {
  destination?: NewSessionDestination;
  submitted: ComposerSessionState;
  getContinuation: () => ComposerSessionState;
  consume?: () => void;
};

type NewTaskContinuationHolder = {
  ownerKey: string;
  state: ComposerSessionState;
  frozen: boolean;
  consumed?: boolean;
};

function emptyNewTaskComposerState(): ComposerSessionState {
  return {
    draft: "",
    attachments: [],
    mentions: {},
    pasteParts: [],
    revertMessageId: null,
  };
}

const noop = () => {};
const emptyAgents = async (): Promise<Agent[]> => [];
const emptyCommands = async (): Promise<SlashCommandOption[]> => [];
const emptyFiles = async (): Promise<string[]> => [];
const EMPTY_RECENT_FILES: string[] = [];
const FALLBACK_MODEL: ModelRef = { providerID: "", modelID: "" };

export function NewTaskComposer(props: NewTaskComposerProps) {
  const { context } = props;
  const ownedDraftKey = context?.draftOwnerKey;
  const draftOwnerKey = ownedDraftKey ?? "legacy";
  const [initialState] = useState(() => props.initialComposer ?? (ownedDraftKey ? useComposerStateStore.getState().sessions[ownedDraftKey] : undefined));
  const [mentions, setMentions] = useState<Record<string, ComposerMentionKind>>(initialState?.mentions ?? {});
  const [attachments, setAttachments] = useState<ComposerAttachment[]>(initialState?.attachments ?? []);
  const [skills, setSkills] = useState<SkillCard[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerEntry[]>([]);
  const [mcpStatuses, setMcpStatuses] = useState<McpStatusMap>({});
  const [mcpStatus, setMcpStatus] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState<PastedTextChip[]>(initialState?.pasteParts ?? []);
  const submittingRef = useRef(false);
  const draftRevisionRef = useRef(0);
  const [pendingSubmission, setPendingSubmission] = useState<ComposerSessionState | null>(null);
  const [submissionError, setSubmissionError] = useState<EngineSessionErrorPresentation | null>(null);
  const [destinationError, setDestinationError] = useState<string | null>(null);
  const [failedSubmission, setFailedSubmission] = useState<ComposerSessionState | null>(null);
  const draftRef = useRef(props.draft);
  const continuationHolderRef = useRef<NewTaskContinuationHolder>({
    ownerKey: draftOwnerKey,
    state: { ...(initialState ?? emptyNewTaskComposerState()), draft: props.draft },
    frozen: false,
  });
  const mountedDraftOwnerKeyRef = useRef(draftOwnerKey);
  const currentHolder = continuationHolderRef.current;
  if (currentHolder.ownerKey !== draftOwnerKey) {
    currentHolder.frozen = true;
    continuationHolderRef.current = {
      ownerKey: draftOwnerKey,
      state: snapshotComposerSessionState({ ...currentHolder.state, draft: props.draft }),
      frozen: false,
    };
  } else if (!currentHolder.frozen) {
    currentHolder.state = { ...currentHolder.state, draft: props.draft };
  }
  draftRef.current = props.draft;
  const workspaceClient = context?.client ?? null;
  const workspaceId = context?.workspaceId ?? null;
  const submissionPreparing = props.busy || pendingSubmission !== null || failedSubmission !== null;
  const groupsByWorkspace = useSessionManagementStore((state) => state.groupsByWorkspace);

  useEffect(() => {
    const holder = continuationHolderRef.current;
    if (!ownedDraftKey || holder.frozen) return;
    useComposerStateStore.setState((state) => ({ sessions: {
      ...state.sessions,
      [holder.ownerKey]: snapshotComposerSessionState(holder.state),
    } }));
  }, [draftOwnerKey, props.draft, attachments, mentions, pastedText]);

  useEffect(() => {
    const holder = continuationHolderRef.current;
    holder.frozen = false;
    if (mountedDraftOwnerKeyRef.current !== draftOwnerKey) {
      mountedDraftOwnerKeyRef.current = draftOwnerKey;
      holder.state = emptyNewTaskComposerState();
      draftRef.current = "";
      submittingRef.current = false;
      props.onDraftChange("");
      setAttachments([]);
      setMentions({});
      setPastedText([]);
      setPendingSubmission(null);
      setSubmissionError(null);
      setDestinationError(null);
      setFailedSubmission(null);
    }
    return () => {
      holder.frozen = true;
      if (ownedDraftKey && !holder.consumed) {
        const snapshot = snapshotComposerSessionState(holder.state);
        useComposerStateStore.setState((state) => ({ sessions: {
          ...state.sessions,
          [holder.ownerKey]: snapshot,
        } }));
      }
    };
  }, [draftOwnerKey]);

  const updateDraft = (value: string) => {
    const holder = continuationHolderRef.current;
    if (holder.frozen) return;
    draftRevisionRef.current += 1;
    draftRef.current = value;
    holder.state = { ...holder.state, draft: value };
    props.onDraftChange(value);
  };

  const updateAttachments = (next: ComposerAttachment[]) => {
    const holder = continuationHolderRef.current;
    if (holder.frozen) return;
    draftRevisionRef.current += 1;
    holder.state = { ...holder.state, attachments: next };
    setAttachments(next);
  };

  const updateMentions = (next: Record<string, ComposerMentionKind>) => {
    const holder = continuationHolderRef.current;
    if (holder.frozen) return;
    draftRevisionRef.current += 1;
    holder.state = { ...holder.state, mentions: next };
    setMentions(next);
  };

  const updatePasteParts = (next: PastedTextChip[]) => {
    const holder = continuationHolderRef.current;
    if (holder.frozen) return;
    draftRevisionRef.current += 1;
    holder.state = { ...holder.state, pasteParts: next };
    setPastedText(next);
  };

  const restoreComposer = (state: ComposerSessionState) => {
    const holder = continuationHolderRef.current;
    if (holder.frozen) return;
    const restored = snapshotComposerSessionState(state);
    holder.state = restored;
    draftRef.current = restored.draft;
    props.onDraftChange(restored.draft);
    setAttachments(restored.attachments);
    setMentions(restored.mentions);
    setPastedText(restored.pasteParts);
  };

  const listSkills = workspaceClient && workspaceId
    ? async (): Promise<SkillCard[]> => {
        const response = await workspaceClient.listSkills(workspaceId, { includeGlobal: true });
        const localSkills = (response.items ?? []).map((skill) => ({
          name: skill.name,
          path: skill.path,
          description: skill.description,
          trigger: skill.trigger,
          scope: skill.scope,
        } satisfies SkillCard));
        setSkills(localSkills);
        return localSkills;
      }
    : undefined;

  const listMcp = workspaceClient && workspaceId
    ? async (): Promise<{ servers: McpServerEntry[]; statuses: McpStatusMap; status: string | null }> => {
        const response = await workspaceClient.listMcp(workspaceId);
        const servers = (response.items ?? []).map((entry) => ({
          name: entry.name,
          config: entry.config as McpServerEntry["config"],
          source: entry.source,
        } satisfies McpServerEntry));
        const statuses: McpStatusMap = {};
        const status = servers.length ? null : "No MCP servers loaded.";
        setMcpServers(servers);
        setMcpStatuses(statuses);
        setMcpStatus(status);
        return { servers, statuses, status };
      }
    : undefined;

  const handleInsertMention = (kind: ComposerMentionKind, value: string, nextDraft?: string) => {
    if (kind === "agent") {
      updateDraft(nextDraft ?? continuationHolderRef.current.state.draft.replace(/@([^\s@]*)$/, ""));
      context?.onSelectAgent(value);
      return;
    }
    updateDraft(nextDraft ?? continuationHolderRef.current.state.draft.replace(/@([^\s@]*)$/, `@${encodeComposerMentionValue(value)} `));
    updateMentions({ ...continuationHolderRef.current.state.mentions, [value]: kind });
  };

  const handlePasteText = (text: string, draftOffset?: number, restoredLinkCount?: number, options?: PasteTextOptions) => {
    const pasted = createPastedTextChip(text, restoredLinkCount, options);
    updatePasteParts([...continuationHolderRef.current.state.pasteParts, pasted]);
    if (!options?.editorOwnsDraft) updateDraft(insertDraftToken(continuationHolderRef.current.state.draft, `[pasted text ${pasted.label}]`, draftOffset));
    return pasted;
  };

  const handleExpandPastedText = (id: string) => {
    const pasted = continuationHolderRef.current.state.pasteParts.find((item) => item.id === id);
    if (!pasted) return;
    updateDraft(continuationHolderRef.current.state.draft.replace(`[pasted text ${pasted.label}]`, pasted.text));
    updatePasteParts(continuationHolderRef.current.state.pasteParts.filter((item) => item.id !== id));
  };

  const handleRemovePastedText = (id: string) => {
    const pasted = continuationHolderRef.current.state.pasteParts.find((item) => item.id === id);
    if (!pasted) return;
    updateDraft(continuationHolderRef.current.state.draft.replace(`[pasted text ${pasted.label}]`, ""));
    updatePasteParts(continuationHolderRef.current.state.pasteParts.filter((item) => item.id !== id));
  };

  const handleDraftChange = (value: string, options?: { preserveAttachments?: boolean }) => {
    if (options?.preserveAttachments) {
      updateDraft(value);
      return;
    }
    const idsInDraft = new Set(
      [...value.matchAll(/\[attachment ([^\]]+)\]/g)].map((match) => match[1]).filter((id): id is string => Boolean(id)),
    );
    const currentAttachments = continuationHolderRef.current.state.attachments;
    const retained = currentAttachments.filter((attachment) => idsInDraft.has(attachment.id));
    if (retained.length !== currentAttachments.length) {
      for (const attachment of currentAttachments) {
        if (!idsInDraft.has(attachment.id)) revokeAttachmentPreview(attachment);
      }
      updateAttachments(retained);
    }
    updateDraft(value);
  };

  const handleAttachFiles = (files: File[], draftOffset?: number) => {
    if (!files.length) return;
    const next: ComposerAttachment[] = files.map((file) => {
      const metadata = resolveAttachmentFileMetadata(file);
      return {
        id: `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        name: file.name,
        mimeType: metadata.mime,
        size: file.size,
        kind: metadata.kind,
        file,
        previewUrl: metadata.kind === "image" ? URL.createObjectURL(file) : undefined,
      };
    });
    updateAttachments([...continuationHolderRef.current.state.attachments, ...next]);
    updateDraft(insertDraftToken(continuationHolderRef.current.state.draft, next.map((attachment) => `[attachment ${attachment.id}]`).join(""), draftOffset));
  };

  const handleRemoveAttachment = (id: string) => {
    const target = continuationHolderRef.current.state.attachments.find((item) => item.id === id);
    if (target) revokeAttachmentPreview(target);
    updateAttachments(continuationHolderRef.current.state.attachments.filter((item) => item.id !== id));
    updateDraft(continuationHolderRef.current.state.draft.replaceAll(`[attachment ${id}]`, ""));
  };

  const handleRunTask = async () => {
    const submissionHolder = continuationHolderRef.current;
    const originalDraft = submissionHolder.state.draft;
    if (submittingRef.current || submissionPreparing || submissionHolder.frozen || (!originalDraft.trim() && !submissionHolder.state.attachments.length)) return;
    const revision = draftRevisionRef.current;
    const submitted = snapshotComposerSessionState(submissionHolder.state);
    const resolved = resolvePastedTextPlaceholders(originalDraft, submitted.pasteParts);
    setSubmissionError(null);
    setDestinationError(null);
    submittingRef.current = true;
    setPendingSubmission(submitted);
    const consume = () => {
      submissionHolder.consumed = true;
      submissionHolder.frozen = true;
      submissionHolder.state = emptyNewTaskComposerState();
      if (ownedDraftKey) useComposerStateStore.getState().clearSession(ownedDraftKey);
      if (context?.workspaceId) clearSessionDraft(context.draftScope, context.workspaceId, context.draftSessionId);
    };
    try {
      const work = props.onRunTask(resolved, submitted.attachments, {
        destination: context?.destination,
        submitted,
        getContinuation: () => snapshotComposerSessionState(submissionHolder.state),
        consume,
      });
      props.onDraftChange("");
      draftRef.current = "";
      submissionHolder.state = emptyNewTaskComposerState();
      setAttachments([]);
      setMentions({});
      setPastedText([]);
      await work;
      if (submissionHolder.consumed) return;
      submissionHolder.state = emptyNewTaskComposerState();
      if (context?.draftOwnerKey) useComposerStateStore.getState().clearSession(context.draftOwnerKey);
    } catch (error) {
      if (submissionHolder.consumed) return;
      blockFirstSubmit(firstSubmitErrorReason(error));
      if (continuationHolderRef.current !== submissionHolder || submissionHolder.frozen) {
        const existing = useComposerStateStore.getState().sessions[submissionHolder.ownerKey];
        if (context?.draftOwnerKey && !existing?.draft && !existing?.attachments.length) {
          useComposerStateStore.setState((state) => ({ sessions: { ...state.sessions, [submissionHolder.ownerKey]: submitted } }));
          if (context.workspaceId) saveSessionDraft(context.draftScope, context.workspaceId, context.draftSessionId, { text: persistableComposerDraftText(submitted.draft), mode: "prompt" });
        }
        return;
      }
      if (draftRevisionRef.current === revision && !draftRef.current) {
        restoreComposer(submitted);
      } else {
        setFailedSubmission(submitted);
      }
      setSubmissionError(presentEngineSessionError(error, "Couldn’t send your message"));
      setPendingSubmission(null);
      submittingRef.current = false;
    }
  };

  const handleUnsupportedFileLinks = (links: string[]) => {
    if (!links.length) return;
    const currentDraft = continuationHolderRef.current.state.draft;
    updateDraft(`${currentDraft}${currentDraft && !currentDraft.endsWith("\n") ? "\n" : ""}${links.join("\n")}`);
  };

  const changeDestination = (destination: NewSessionDestination) => {
    const source = context?.destination;
    if (!source || !context?.onChangeDestination || submittingRef.current) return;
    if (source.workspaceId === destination.workspaceId && newSessionDraftSlot(source) === newSessionDraftSlot(destination)) return;
    const holder = continuationHolderRef.current;
    if (draftWorkspaceChangeBlocked(source.workspaceId, destination.workspaceId, holder.state)) {
      setDestinationError("Remove folder files before changing folder.");
      return;
    }
    try {
      context.onChangeDestination(source, destination, snapshotComposerSessionState(holder.state));
      holder.state = emptyNewTaskComposerState();
      props.onDraftChange("");
    } catch (error) {
      setDestinationError(error instanceof Error ? error.message : "Could not change destination.");
    }
  };

  const changeDestinationRef = useRef(changeDestination);
  changeDestinationRef.current = changeDestination;
  const moveTargetKey = context?.draftOwnerKey;
  useEffect(() => {
    const onMove = (event: Event) => {
      if (!(event instanceof CustomEvent) || !moveTargetKey || event.detail?.draftOwnerKey !== moveTargetKey) return;
      const source = context?.destination;
      if (!source) return;
      const groupId = typeof event.detail.groupId === "string" && event.detail.groupId ? event.detail.groupId : undefined;
      changeDestinationRef.current({ ...source, groupId });
    };
    window.addEventListener(MOVE_NEW_TASK_DRAFT_EVENT, onMove);
    return () => window.removeEventListener(MOVE_NEW_TASK_DRAFT_EVENT, onMove);
  }, [moveTargetKey, context?.destination]);

  const composer = (
    <ReactSessionComposer
      modelUnavailable={context?.modelUnavailable}
      modelUnavailableMessage={context?.modelUnavailableMessage}
      modelPickerOpen={context?.modelPickerOpen ?? false}
      selectedModel={context?.selectedModel ?? FALLBACK_MODEL}
      modelOptions={context?.modelOptions}
      onModelPickerOpenChange={context?.onModelPickerOpenChange ?? noop}
      onModelChange={context?.onModelChange ?? noop}
      modelVariantLabel={context?.modelVariantLabel ?? ""}
      modelVariant={context?.modelVariant ?? null}
      modelBehaviorOptions={context?.modelBehaviorOptions}
      onModelVariantChange={context?.onModelVariantChange ?? noop}
      agentLabel={context?.agentLabel ?? t("session.default_agent")}
      selectedAgent={context?.selectedAgent ?? null}
      listAgents={context?.listAgents ?? emptyAgents}
      onSelectAgent={context?.onSelectAgent ?? noop}
      listCommands={context?.listCommands ?? emptyCommands}
      listSkills={listSkills}
      skills={skills}
      listMcp={listMcp}
      mcpServers={mcpServers}
      mcpStatus={mcpStatus}
      mcpStatuses={mcpStatuses}
      onOpenSettingsSection={context?.onOpenSettingsSection}
      searchFiles={context?.searchFiles ?? emptyFiles}
      inlineSuggestions={context?.inlineSuggestions}
      contextControl={context?.destination?.workspaceId && context.workspaceOptions ? <NewTaskDestinationMenu
        destination={context.destination}
        workspaces={context.workspaceOptions}
        groupsByWorkspace={Object.fromEntries(context.workspaceOptions.map((workspace) => [workspace.id, groupsByWorkspace[workspace.id]?.groups ?? []]))}
        hasDraft={Boolean(props.draft || attachments.length)}
        workspaceChangeBlocked={draftHasWorkspaceFiles({ draft: props.draft, attachments, mentions })}
        disabled={pendingSubmission !== null || failedSubmission !== null}
        onChange={changeDestination}
        onDiscard={() => {
          attachments.forEach(revokeAttachmentPreview);
          restoreComposer(emptyNewTaskComposerState());
          setSubmissionError(null);
          setDestinationError(null);
        }}
      /> : null}
      runModeControl={<WorkspaceRunModeMenu client={workspaceClient} workspaceId={workspaceId} busy={props.busy} />}
      sandboxModeControl={props.sandboxModeControl ?? <WorkspaceSandboxModePill client={workspaceClient} workspaceId={workspaceId} onOpenPermissions={() => context?.onOpenSettingsSection?.("permissions")} />}
      draft={props.draft}
      firstTaskStarter={props.firstTaskStarter}
      mentions={mentions}
      onDraftChange={handleDraftChange}
      onSend={handleRunTask}
      onSteer={noop}
      onQueue={noop}
      onStop={noop}
      busy={false}
      steering={false}
      submissionPreparing={submissionPreparing}
      submissionPreparingLabel={failedSubmission ? "Restore the unsent message before sending" : "Send"}
      queuedCount={0}
      disabled={Boolean(context?.modelUnavailable)}
      disabledReasons={["send_model_unavailable"]}
      preparingReasons={failedSubmission ? ["send_restore_unsent"] : ["send_creating_session"]}
      statusLabel=""
      attachments={attachments}
      onAttachFiles={handleAttachFiles}
      onRemoveAttachment={handleRemoveAttachment}
      attachmentsEnabled
      attachmentsDisabledReason={null}
      recentFiles={EMPTY_RECENT_FILES}
      onInsertMention={handleInsertMention}
      onPasteText={handlePasteText}
      onUnsupportedFileLinks={handleUnsupportedFileLinks}
      pastedText={pastedText}
      onExpandPastedText={handleExpandPastedText}
      onRemovePastedText={handleRemovePastedText}
      flush={props.flush ?? true}
      draftScopeKey={ownedDraftKey || `new-task:${workspaceId ?? "chat-first"}`}
    />
  );

  return (
    <div>
      {destinationError ? <div role="alert" className="mb-2 text-sm text-destructive">{destinationError}</div> : null}
      {submissionError ? <TaskRecovery title={submissionError.kind === "generic" ? "Couldn’t send your message" : submissionError.title}
        description={failedSubmission ? "Your unsent message is saved below." : "Your draft is still here. Try sending it again."}
        technicalDetails={submissionError.technicalDetails} /> : null}
      {failedSubmission ? <button type="button" disabled={Boolean(props.draft || attachments.length)} className="mb-2 text-sm disabled:opacity-50" onClick={() => {
        restoreComposer(failedSubmission);
        setFailedSubmission(null);
      }}>Clear the current draft to restore the unsent message</button> : null}
      {composer}
    </div>
  );
}

function revokeAttachmentPreview(attachment: { previewUrl?: string | undefined }) {
  if (!attachment.previewUrl) return;
  URL.revokeObjectURL(attachment.previewUrl);
}
