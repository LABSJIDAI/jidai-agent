"use memo";

import * as React from "react"
import {
  Check,
  Copy,
  Download,
  FileIcon,
  FolderOpen,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Split,
  Undo2,
  WifiOff,
} from "@/brand/icons"
import {
  DynamicToolUIPart,
  isFileUIPart,
  isToolUIPart,
  ToolUIPart,
  type FileUIPart,
  type UIMessage,
} from "ai"
import type { SessionStatus } from "@opencode-ai/sdk/v2/client"
import { openDesktopUrl } from "@/app/lib/desktop"
import { isElectronRuntime } from "@/app/lib/runtime-env"
import { SYNTHETIC_SESSION_ERROR_MESSAGE_PREFIX } from "@/app/types"
import { t } from "@/i18n"
import { useOpenTargets } from "@/lib/target-provider"
import { MadeFiles } from "@/brand/files/made-files"
import { dayWord } from "@/brand/home/later"
import { openTargetFromUrl } from "@/react-app/domains/session/artifacts/open-target"
import { isSessionInterruption, latestSessionErrorMessage, legacyGatewaySelectionError, presentEngineSessionError, sessionErrorAction, sessionErrorPresentationFromUIMessage, sessionErrorRemediationFirst, type EngineSessionErrorPresentation } from "@/react-app/domains/session/sync/session-error"
import { TaskRecovery } from "./task-recovery"
import { BackgroundTaskNotice, SubagentNoticeRow, backgroundShellNoticeFromMessage, subagentNoticeFromMessage } from "./background-tasks"
import { replyModelLabel, replyModelProvider } from "@/react-app/domains/session/sync/reply-model"
import { ProviderIcon } from "@/react-app/design-system/provider-icon"
import { openAlternativeModelPicker } from "@/react-app/domains/models/open-model-picker"
import { ApplyPatchTool } from "@/components/tools/apply-patch"
import { BashTool } from "@/components/tools/bash"
import { EditTool } from "@/components/tools/edit"
import { ReadFileTool, WriteFileTool } from "@/components/tools/file"
import { GlobTool } from "@/components/tools/glob"
import { GrepTool } from "@/components/tools/grep"
import { LspTool } from "@/components/tools/lsp"
import { QuestionTool, questionToolAnswers } from "@/components/tools/question"
import { SkillTool } from "@/components/tools/skill"
import { TodoWriteTool } from "@/components/tools/todowrite"
import { WebfetchTool } from "@/components/tools/webfetch"
import { WebsearchTool } from "@/components/tools/websearch"
import { useMessageList, useSessionErrorMessage } from "@/components/chat/message-list-provider"
import { TaskSuggestions } from "@/components/chat/task-suggestions"
import { useSessionReferencesMaybe, type SessionReferences } from "@/components/chat/session-reference-context"
import { SessionReferenceLink } from "@/components/chat/session-reference-link"
import { ProgressiveMessageList, type MessageListViewport } from "@/components/chat/progressive-message-list"
import {
  DescriptiveButtonContent,
  DescriptiveButtonDescription,
  DescriptiveButtonIcon,
  DescriptiveButtonTitle,
} from "@/components/descriptive-button"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ActionContextMenu } from "@/components/ui/action-context-menu"
import type { MenuAction } from "@/components/ui/action-menu-model"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ImageAttachmentBadge } from "@/components/chat/image-attachment-badge"
import { AttachmentFileChip, ComposerBadgeChip, ComposerPillChip, PastedTextChip } from "@/components/chat/composer-pill"
import { agentBadge, fileMentionBadge } from "@/react-app/domains/session/surface/composer/composer-chips"
import { isChatAttachmentUrl } from "@/components/ui/file-actions/chat-attachment-url"
import { splitComposerPillText } from "@/react-app/domains/session/surface/composer/composer-pills"
import { composerDraftFromSentParts, sentTextPartToken } from "@/react-app/domains/session/surface/composer/sent-message-tokens"
import { Image } from "@/components/ui/image"
import {
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
} from "@/components/ui/message"
import { Tool } from "@/components/ui/tool"
import { CapabilityCallLine } from "@/components/chat/capability-call-line"
import { CodeModeTool, isSilentCodeModePart } from "@/components/chat/code-mode-tool"
import { jidaiNativeFailure } from "@/lib/jidai-native-activity"
import { TextSentenceLine, TrailingChevron } from "@/components/chat/activity-rail"
import { codeModeToolCalls } from "@/lib/code-mode-tools"
import { dedupeRenderedTurnErrors, joinRecoveredReplies } from "@/react-app/domains/session/sync/transcript-reconcile"
import { inlineMcpAppLaunch, hasPreservedMcpAppResult, McpAppFrame } from "@/components/chat/mcp-app-frame"
import { ReasoningBlock } from "@/components/chat/reasoning-block"
import { SubagentRunLine, useRunningSubagentIds } from "@/components/chat/subagent-run-line"
import type { RunningJob } from "@/app/lib/background-shell-tasks"
import { ToolAggregateGroup } from "@/components/chat/tool-aggregate-group"
import {
  CurrentToolLifecycleProvider,
  useCurrentToolLifecycleResolver,
} from "@/components/chat/current-tool-lifecycle-context"
import {
  isApplyPatchToolPart,
  isBashToolPart,
  isEditToolPart,
  isGlobToolPart,
  isGrepToolPart,
  isLspToolPart,
  isQuestionToolPart,
  isReadToolPart,
  isSkillToolPart,
  isTaskToolPart,
  taskChildSessionId,
  isTodoWriteToolPart,
  isWebFetchToolPart,
  isWebSearchToolPart,
  isWriteToolPart,
} from "@/lib/build-in-tools"
import type { ThreadStatus } from "@/lib/messages"
import { useShallow } from "zustand/react/shallow"
import { useSessionActivityStore, type SessionActivityStatus, type WaitInterval } from "@/react-app/domains/session/status/session-activity-store"
import { activeDelegatedTasks, hasNoNewActivity, lastTaskProgressAt } from "@/react-app/domains/session/status/session-progress"
import { revalidateWorkspaceSessionSync } from "@/react-app/domains/session/sync/session-sync"
import { useWorkspaceMaybe } from "@/react-app/shell/workspace-provider"
import { formatElapsedSeconds, formatToolCallDuration } from "@/lib/tool-call-duration"
import { collectLatestAssistantToolParts } from "@/lib/latest-assistant-tool-parts"
import { isToolPartInFlight } from "@/lib/tool-activity"
import { faviconUrlForHref } from "@/lib/favicon"
import { useOpenArtifactPath } from "@/lib/artifacts"
import { cn } from "@/lib/utils"
import { DevProfiler } from "@/react-app/shell/dev-profiler"
import { groupMessages, isMessageGroup, getLastTextPart, getAggregateOnlyParts, getAssistantRenderGroups, getFileTitle, getMediaBadge, getMessageCompleted, getMessageCreated, getRunStartedAt, getWaitedMs, formatMessageTimestamp, splitTurnAtAnswer, type UIMessageWithIndex, getMessagesText, getSafeFileDownloadUrl, getSafeFileRevealPath } from "./utils"
import { type AnyToolPart } from "@/lib/tool-aggregate"
import { collectComputerSessionHistory, withoutComputerHistory, type ComputerSessionHistory as ComputerHistory } from "@/lib/computer-session-history"
import { ComputerSessionHistory, desktopSavedFileActions } from "./computer-session-history"
import { ComputerCrewCard, useComputerCrew } from "./computer-crew"
import { useComputerSessionHistoryStore } from "./computer-session-history-store"
import { resolveConnectorToolIdentity } from "@/react-app/kernel/connector-tool-identity"

const SEARCH_HIGHLIGHT_MARK_CLASS = "rounded px-0.5 bg-amber-4/70 text-current"

const COLLAPSED_STEP_RUN_MIN_ROWS = 1

const InlineResultsContext = React.createContext<ReadonlyMap<string, DynamicToolUIPart>>(new Map())
const NO_PINNED_QUESTIONS: ReadonlySet<string> = new Set()
const PinnedQuestionsContext = React.createContext<ReadonlySet<string>>(NO_PINNED_QUESTIONS)
const ParentRunActiveContext = React.createContext(true)
const RetryableSessionErrorId = React.createContext<string | undefined>(undefined)
const ComputerHistoryContext = React.createContext<ComputerHistory | null>(null)

function MessageTimestamp({ message, className }: { message: UIMessage; className?: string }) {
  const created = getMessageCreated(message)
  if (created === null) return null

  return (
    <span
      className={cn(
        "select-none whitespace-nowrap text-[11px] tabular-nums text-muted-foreground/70",
        className
      )}
      title={new Date(created).toLocaleString()}
    >
      {formatMessageTimestamp(created)}
    </span>
  )
}

interface ToolMessageProps {
  part: ToolUIPart | DynamicToolUIPart
  repeat?: number
}

class ToolMessage extends React.Component<ToolMessageProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error("[tool-part] render failed", error)
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="text-xs text-muted-foreground">Tool step unavailable</div>
      )
    }
    return <ToolMessageInner part={this.props.part} repeat={this.props.repeat} />
  }
}

const ToolMessageInner = ({ part, repeat }: ToolMessageProps) => {
  const { connectorIdentities } = useMessageList()
  const pinnedQuestions = React.useContext(PinnedQuestionsContext)
  const parentActive = React.useContext(ParentRunActiveContext)
  const resolveLifecycle = useCurrentToolLifecycleResolver()
  const lifecycle = resolveLifecycle(part.toolCallId, isToolPartInFlight(part))
  const calls = part.type === "dynamic-tool" ? codeModeToolCalls(part) : null
  if (isTaskToolPart(part)) return <SubagentRunLine part={part} parentActive={parentActive} />

  if (part.type === "dynamic-tool" && calls) {
    return <CodeModeTool part={part} calls={calls} lifecycle={lifecycle} connectors={connectorIdentities} />
  }

  if (lifecycle === "waiting") {
    return (
      <div className="flex min-h-6.5 items-center text-sm" data-tool-lifecycle="waiting" role="status">
        <TextSentenceLine verb={t("text_activity.waiting_for_you")} tone="waiting" />
      </div>
    )
  }

  const statusUnknown = isToolPartInFlight(part) && (lifecycle === "interrupted" || (!lifecycle && !parentActive))
  if (statusUnknown) {
    return (
      <div className="text-sm text-muted-foreground" data-tool-lifecycle="unknown">
        {part.type === "dynamic-tool" ? (
          <CapabilityCallLine part={part} connector={resolveConnectorToolIdentity(part, connectorIdentities)} statusUnknown />
        ) : "Tool activity — status unavailable"}
      </div>
    )
  }

  if (isBashToolPart(part)) {
    return <BashTool part={part} />
  }

  if (isEditToolPart(part)) {
    return <EditTool part={part} />
  }

  if (isWriteToolPart(part)) {
    return <WriteFileTool part={part} />
  }

  if (isReadToolPart(part)) {
    return <ReadFileTool part={part} />
  }

  if (isGrepToolPart(part)) {
    return <GrepTool part={part} />
  }

  if (isGlobToolPart(part)) {
    return <GlobTool part={part} />
  }

  if (isLspToolPart(part)) {
    return <LspTool part={part} />
  }

  if (isApplyPatchToolPart(part)) {
    return <ApplyPatchTool part={part} />
  }

  if (isSkillToolPart(part)) {
    return <SkillTool part={part} />
  }

  if (isTodoWriteToolPart(part)) {
    return <TodoWriteTool part={part} />
  }

  if (isWebFetchToolPart(part)) {
    return <WebfetchTool part={part} />
  }

  if (isWebSearchToolPart(part)) {
    return <WebsearchTool part={part} />
  }

  if (isQuestionToolPart(part)) {
    return pinnedQuestions.has(part.toolCallId) ? null : <QuestionTool part={part} />
  }

  if (part.type === "dynamic-tool") {
    return (
      <CapabilityCallLine
        part={part}
        connector={resolveConnectorToolIdentity(part, connectorIdentities)}
        shimmer={isToolPartInFlight(part)}
        repeat={repeat}
      />
    )
  }

  return (
    <Tool toolPart={part} />
  )
}

const isEmptyMessage = (message: UIMessage): boolean => message.parts.length === 0

function isSilentAppLookup(part: DynamicToolUIPart): boolean {
  if (part.state !== "output-available") return false
  if (part.toolName === "jidai_context") return true
  const catalogSearch = part.toolName === "search" || part.toolName.endsWith("search_capabilities")
  return catalogSearch
}

function isFailedStep(part: ToolUIPart | DynamicToolUIPart): boolean {
  return part.state === "output-error" || (part.type === "dynamic-tool" && jidaiNativeFailure(part) !== null)
}

export function stepsNeedAttention(items: readonly UIMessageWithIndex[], answered: boolean): boolean {
  return items.some(({ message }) => message.role === "assistant" && !isSessionErrorMessage(message) && message.parts.some((part) => {
    if (!isToolUIPart(part)) return false
    if (isQuestionToolPart(part) && isToolPartInFlight(part)) return true
    if (answered) return false
    if (isFailedStep(part)) return true
    return part.type === "dynamic-tool" && (codeModeToolCalls(part) ?? []).some(isFailedStep)
  }))
}

export function turnAnswered(proseItems: readonly UIMessageWithIndex[]): boolean {
  const last = proseItems.at(-1)
  if (!last || isSessionErrorMessage(last.message)) return false
  return proseItems.some(({ message }) => message.role === "assistant" && !isSessionErrorMessage(message)
    && message.parts.some((part) => part.type === "text" && part.text.trim().length > 0))
}

function withoutSilentSteps(messages: UIMessage[]): UIMessage[] {
  let changed = false
  const next = messages.flatMap((message) => {
    if (message.role !== "assistant") return [message]
    const parts = message.parts.filter((part) => !(part.type === "dynamic-tool"
      && (part.toolName === "use_private_values" || isSilentCodeModePart(part) || isSilentAppLookup(part))))
    if (parts.length === message.parts.length) return [message]
    changed = true
    return parts.length > 0 ? [{ ...message, parts }] : []
  })
  return changed ? next : messages
}

type RetryStatus = Extract<SessionStatus, { type: "retry" }>

function isSessionErrorMessage(message: UIMessage) {
  return message.id.startsWith(SYNTHETIC_SESSION_ERROR_MESSAGE_PREFIX)
}

function retryDelaySeconds(status: RetryStatus) {
  return Math.max(0, Math.round((status.next - Date.now()) / 1000))
}

interface FileMessageProps {
  part: FileUIPart
  tone: "user" | "assistant"
}

export function FileMessage({ part, tone }: FileMessageProps) {
  const openArtifactPath = useOpenArtifactPath()
  const title = getFileTitle(part)
  const badge = getMediaBadge(part)
  const revealPath = getSafeFileRevealPath(part)
  const isImage = part.mediaType.startsWith("image/") && Boolean(part.url) && !revealPath
  const downloadUrl = getSafeFileDownloadUrl(part)
  const { isLocalWorkspace } = useOpenTargets()
  const canReveal = isLocalWorkspace && isElectronRuntime() && Boolean(revealPath)

  const handleDownload = React.useCallback(() => {
    if (!downloadUrl) return
    const anchor = document.createElement("a")
    anchor.href = downloadUrl
    anchor.download = title
    anchor.rel = "noopener noreferrer"
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
  }, [downloadUrl, title])

  const handleReveal = React.useCallback(() => {
    if (!revealPath) return
    openArtifactPath(revealPath, { external: true, reveal: true })
  }, [openArtifactPath, revealPath])

  const fileContent = (
    <>
      <DescriptiveButtonIcon>
        <FileIcon className="size-5 shrink-0" />
      </DescriptiveButtonIcon>
      <DescriptiveButtonContent className="gap-0">
        <DescriptiveButtonTitle className="truncate text-xs">{title}</DescriptiveButtonTitle>
        {badge ? (
          <DescriptiveButtonDescription className="text-[10px]">
            {badge}
          </DescriptiveButtonDescription>
        ) : null}
      </DescriptiveButtonContent>
    </>
  )

  const actions = downloadUrl || canReveal ? (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`More actions for ${title}`}
          >
            <MoreHorizontal />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-44">
        {downloadUrl ? (
          <DropdownMenuItem onClick={handleDownload}>
            <Download />
            Download
          </DropdownMenuItem>
        ) : null}
        {canReveal ? (
          <DropdownMenuItem onClick={handleReveal}>
            <FolderOpen />
            Reveal in Finder
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null

  if (isImage && tone === "user" && !revealPath) {
    return <ImageAttachmentBadge src={part.url} alt={title} />
  }

  if (tone === "user" && revealPath && !isChatAttachmentUrl(part.url)) {
    return (
      <>
        <button type="button" className="inline rounded-lg align-middle" onClick={() => openArtifactPath(revealPath)} title={`Open ${title} in Artifacts`}>
          <ComposerBadgeChip badge={fileMentionBadge(revealPath)} className="mx-0" />
        </button>
      </>
    )
  }

  if (tone === "user") {
    return (
      <AttachmentFileChip
        filename={title}
        mime={part.mediaType}
        bytes={fileBytes(part)}
        onOpen={revealPath ? () => openArtifactPath(revealPath) : undefined}
        actions={actions}
      />
    )
  }

  if (isImage) {
    return (
      <>
        <Image
          src={part.url}
          alt={title}
          loading="lazy"
          decoding="async"
          previewMaxWidth={280}
          previewMaxHeight={160}
          className="rounded-xl border border-border/70"
        />
      </>
    )
  }

  return (
    <div className="flex h-auto w-fit min-w-0 max-w-full shrink items-center justify-start gap-2 rounded-xl border border-border/70 bg-background/40 ps-2 pe-2 py-1 text-left text-sm font-medium whitespace-normal">
      {revealPath ? (
        <button
          type="button"
          className="flex min-w-0 items-center gap-2 pe-2 text-left transition-opacity hover:opacity-80"
          onClick={() => openArtifactPath(revealPath)}
          title={`Open ${title} in Artifacts`}
        >
          {fileContent}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-2 pe-2">{fileContent}</div>
      )}
      {actions}
    </div>
  )
}

interface CopyMessageButtonProps {
  messages: UIMessage[]
}

function CopyMessageButton({ messages }: CopyMessageButtonProps) {
  const [copied, setCopied] = React.useState(false)
  const text = React.useMemo(() => getMessagesText(messages), [messages])

  const onCopy = React.useCallback(async () => {
    if (!text) {
      return
    }

    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
    }
  }, [text])

  if (!text) {
    return null
  }

  return (
    <MessageAction tooltip={copied ? "Copied!" : "Copy"}>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Copy message"
        onClick={() => void onCopy()}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </MessageAction>
  )
}

type AssistantMessageProps = {
  message: UIMessage
  isLastMessage: boolean
  isStreaming: boolean
  isLastStep: boolean
  finalAssistantReply?: boolean
  hideReasoning?: boolean
}

const AssistantMessage = React.memo(
  ({ message, isStreaming, finalAssistantReply, hideReasoning }: AssistantMessageProps) => {
    const { showThinking, highlightQuery, onRunCommand } = useMessageList()
    const computerHistory = React.useContext(ComputerHistoryContext)
    const inlineResults = React.useContext(InlineResultsContext)
    const assistantRenderGroups = React.useMemo(
      () => {
        const groups = getAssistantRenderGroups(withoutComputerHistory(message.parts, computerHistory), showThinking)
        return hideReasoning ? groups.filter((group) => group.kind !== "reasoning") : groups
      },
      [hideReasoning, message.parts, showThinking, computerHistory]
    )

    const finalReplyGroup = finalAssistantReply ? assistantRenderGroups.findLast((group) => group.kind !== "file" && group.kind !== "reasoning") : undefined

    return (
      <Message
        className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 px-2 md:px-10"
        data-message-id={message.id}
        data-message-role={message.role}
      >
        <div
          className="group flex w-full flex-col gap-0 space-y-2"
        >
          {assistantRenderGroups.map((group, index) => {
            if (group.kind === "text") {
              return (
                <div key={`text-${index}`} data-assistant-reply-prose="" className="flex min-w-0 items-start gap-2">
                  <MessageContent
                    className={"text-foreground prose w-full min-w-0 flex-1 rounded-lg bg-transparent p-0"}
                    markdown
                    sessionReferences
                    githubReferences
                    onRunCommand={onRunCommand}
                    isStreaming={isStreaming}
                    finalAssistantReply={group === finalReplyGroup}
                    highlightQuery={highlightQuery}
                  >
                    {group.text}
                  </MessageContent>
                </div>
              )
            }

            if (group.kind === "reasoning") {
              return (
                <ReasoningBlock
                  key={`reasoning-${index}`}
                  disclosureKey={JSON.stringify(["reasoning", message.id, index])}
                  text={group.text}
                  isStreaming={group.isStreaming}
                  durationMs={group.durationMs}
                />
              )
            }

            if (group.kind === "file") {
              return (
                <div key={`file-${index}`} className="w-fit max-w-full">
                  <FileMessage part={group.part} tone="assistant" />
                </div>
              )
            }

            if (group.kind === "tool-aggregate") {
              return (
                <div key={`tool-aggregate-${index}`} className="w-full">
                  <ToolAggregateGroup messageId={message.id} parts={group.parts} thoughts={group.thoughts} />
                </div>
              )
            }

            const inline = inlineResults.get(group.part.toolCallId)
            if (inline) return inline === group.part ? (
              <div key={`inline-${inline.toolCallId}`} className="w-full min-w-0 empty:hidden">
                <McpAppFrame part={inline} />
              </div>
            ) : null

            return (
              <div key={`tool-${index}`} className="w-full">
                <ToolMessage part={group.part} repeat={group.repeat} />
              </div>
            )
          })}
        </div>
      </Message>
    )
  }
)

AssistantMessage.displayName = "AssistantMessage"

type UserMessageProps = {
  message: UIMessage
}

function fileBytes(part: FileUIPart) {
  const metadata = part.providerMetadata?.engine
  const bytes = metadata && typeof metadata === "object" && "bytes" in metadata ? metadata.bytes : undefined
  return typeof bytes === "number" ? bytes : undefined
}

function renderSentTokenChip(part: UIMessage["parts"][number], key: string) {
  const token = sentTextPartToken(part)
  if (!token) return null
  switch (token.kind) {
    case "pill":
      return <ComposerPillChip key={key} pill={token.pill} />
    case "pasted":
      return part.type === "text" ? <PastedTextChip key={key} text={part.text} /> : null
    case "agent":
      return <ComposerBadgeChip key={key} badge={agentBadge(token.name)} />
    case "file":
      return <ComposerBadgeChip key={key} badge={fileMentionBadge(token.path)} />
  }
}

function renderPlainTextWithSearchHighlights(text: string, highlightQuery: string | undefined, keyPrefix: string) {
  const needle = highlightQuery?.trim().toLowerCase() ?? ""
  if (needle.length < 2) return text

  const lower = text.toLowerCase()
  if (!lower.includes(needle)) return text

  const nodes: React.ReactNode[] = []
  let cursor = 0
  let matchIndex = lower.indexOf(needle)
  while (matchIndex >= 0) {
    if (matchIndex > cursor) {
      nodes.push(text.slice(cursor, matchIndex))
    }
    const end = matchIndex + needle.length
    nodes.push(
      <mark
        key={`${keyPrefix}:match:${matchIndex}`}
        data-search-highlight="true"
        className={SEARCH_HIGHLIGHT_MARK_CLASS}
      >
        {text.slice(matchIndex, end)}
      </mark>
    )
    cursor = end
    matchIndex = lower.indexOf(needle, cursor)
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor))
  }

  return nodes
}

function renderPlainTextWithSessionReferences(text: string, highlightQuery: string | undefined, keyPrefix: string, references: SessionReferences | undefined) {
  if (!references) return renderPlainTextWithSearchHighlights(text, highlightQuery, keyPrefix)
  const nodes: React.ReactNode[] = []
  let cursor = 0
  for (const match of text.matchAll(/[^\s()[\]{}<>"'`]+/g)) {
    const raw = match[0].replace(/[.,;:!]+$/, "")
    const reference = references.resolve(raw)
    if (!reference) continue
    const start = match.index
    nodes.push(
      <React.Fragment key={`${keyPrefix}:pre:${cursor}`}>
        {renderPlainTextWithSearchHighlights(text.slice(cursor, start), highlightQuery, `${keyPrefix}:pre:${cursor}`)}
      </React.Fragment>
    )
    const needle = highlightQuery?.trim().toLowerCase() ?? ""
    nodes.push(
      <SessionReferenceLink key={`${keyPrefix}:session:${start}`} reference={reference} openReference={references.openReference}>
        {needle.length >= 2 && raw.toLowerCase().includes(needle) ? (
          <mark data-search-highlight="true" className={SEARCH_HIGHLIGHT_MARK_CLASS}>{reference.title}</mark>
        ) : renderPlainTextWithSearchHighlights(reference.title, highlightQuery, `${keyPrefix}:title:${start}`)}
      </SessionReferenceLink>
    )
    cursor = start + raw.length
  }
  nodes.push(
    <React.Fragment key={`${keyPrefix}:post:${cursor}`}>
      {renderPlainTextWithSearchHighlights(text.slice(cursor), highlightQuery, `${keyPrefix}:post:${cursor}`)}
    </React.Fragment>
  )
  return nodes
}

const PLAIN_URL_RE = /https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?]/g

function renderPlainTextWithLinks(text: string, highlightQuery: string | undefined, keyPrefix: string, references: SessionReferences | undefined) {
  const nodes: React.ReactNode[] = []
  let cursor = 0
  for (const match of text.matchAll(PLAIN_URL_RE)) {
    const start = match.index
    const url = match[0]
    if (start > cursor) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}:pre:${cursor}`}>
          {renderPlainTextWithSessionReferences(text.slice(cursor, start), highlightQuery, `${keyPrefix}:pre:${cursor}`, references)}
        </React.Fragment>
      )
    }
    const favicon = faviconUrlForHref(url)
    nodes.push(
      <a
        key={`${keyPrefix}:url:${start}`}
        href={url}
        target="_blank"
        rel="noreferrer noopener"
        className="text-[var(--link)] underline-offset-3 hover:underline break-all"
      >
        {favicon ? (
          <img
            src={favicon}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="me-1 inline-block size-3.5 rounded-[3px] align-[-2px]"
          />
        ) : null}
        {url}
      </a>
    )
    cursor = start + url.length
  }
  if (nodes.length === 0) return renderPlainTextWithSessionReferences(text, highlightQuery, keyPrefix, references)
  if (cursor < text.length) {
    nodes.push(
      <React.Fragment key={`${keyPrefix}:post:${cursor}`}>
        {renderPlainTextWithSessionReferences(text.slice(cursor), highlightQuery, `${keyPrefix}:post:${cursor}`, references)}
      </React.Fragment>
    )
  }
  return nodes
}

function renderUserTextWithPills(text: string, highlightQuery: string | undefined, references: SessionReferences | undefined) {
  const segments = splitComposerPillText(text)
  if (segments.length === 1 && typeof segments[0] === "string") return renderPlainTextWithLinks(text, highlightQuery, "text", references)
  let offset = 0
  return segments.map((segment) => {
    const key = `${offset}`
    if (typeof segment !== "string") {
      offset += 1
      return <ComposerPillChip key={`pill:${key}`} pill={segment} />
    }
    offset += segment.length
    return <React.Fragment key={`text:${key}`}>{renderPlainTextWithLinks(segment, highlightQuery, key, references)}</React.Fragment>
  })
}

function renderUserProse(text: string, highlightQuery: string | undefined, references: SessionReferences | undefined) {
  const nodes: React.ReactNode[] = []
  const ticks = /`+/g
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = ticks.exec(text))) {
    const start = match.index
    const delimiter = match[0]
    const bodyStart = ticks.lastIndex
    let closing: RegExpExecArray | null
    do {
      closing = ticks.exec(text)
    } while (closing && closing[0] !== delimiter)
    const end = closing ? ticks.lastIndex : text.length
    const body = text.slice(bodyStart, closing?.index ?? text.length)
    const exactId = Boolean(closing) && /^ses_[A-Za-z0-9][A-Za-z0-9_-]*$/.test(body)
    nodes.push(
      <React.Fragment key={`prose:${cursor}`}>
        {renderUserTextWithPills(text.slice(cursor, start), highlightQuery, references)}
      </React.Fragment>,
      <React.Fragment key={`inline-code:${start}`}>
        {renderUserTextWithPills(text.slice(start, end), highlightQuery, exactId ? references : undefined)}
      </React.Fragment>
    )
    cursor = end
    if (!closing) break
  }
  nodes.push(<React.Fragment key={`prose:${cursor}`}>{renderUserTextWithPills(text.slice(cursor), highlightQuery, references)}</React.Fragment>)
  return nodes
}

function renderUserText(text: string, highlightQuery: string | undefined, references: SessionReferences | undefined) {
  if (!references) return renderUserTextWithPills(text, highlightQuery, undefined)
  const nodes: React.ReactNode[] = []
  const blocks = /^(?:[ \t]*(?:>[ \t]*)*(?:(?:[-+*]|\d+[.)])[ \t]+)?(`{3,}|~{3,})[^\n]*(?:\n|$)|(?: {4}|\t)[^\n]*(?:\n|$))/gm
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = blocks.exec(text))) {
    const start = match.index
    const fence = match[1]
    let end = blocks.lastIndex
    if (fence) {
      const closing = new RegExp(`^[ \\t]*(?:>[ \\t]*)*${fence[0]}{${fence.length},}[ \\t]*\\r?(?:\\n|$)`, "gm")
      closing.lastIndex = end
      end = closing.exec(text) ? closing.lastIndex : text.length
      blocks.lastIndex = end
    }
    nodes.push(
      <React.Fragment key={`prose:${cursor}`}>
        {renderUserProse(text.slice(cursor, start), highlightQuery, references)}
      </React.Fragment>,
      <React.Fragment key={`code-block:${start}`}>
        {renderUserTextWithPills(text.slice(start, end), highlightQuery, undefined)}
      </React.Fragment>
    )
    cursor = end
  }
  nodes.push(<React.Fragment key={`prose:${cursor}`}>{renderUserProse(text.slice(cursor), highlightQuery, references)}</React.Fragment>)
  return nodes
}

const FOLLOW_UP_WAITING_DELAY_MS = 600

function FollowUpWaitingStatus() {
  return (
    <span
      role="status"
      data-follow-up-waiting
      className="px-1 text-xs text-muted-foreground animate-in fade-in duration-200"
      style={{ animationDelay: `${FOLLOW_UP_WAITING_DELAY_MS}ms`, animationFillMode: "backwards" }}
    >
      {t("session.follow_up_waiting")}
    </span>
  )
}

const UserMessage = React.memo(
  ({ message }: UserMessageProps) => {
    const { onRevertToUserMessage, onEditUserMessage, highlightQuery, readOnly, waitingFollowUpIds } = useMessageList()
    const references = useSessionReferencesMaybe()
    const waitingForStep = waitingFollowUpIds.includes(message.id)
    const { onOpenTarget } = useOpenTargets()
    const openLink = (event: React.MouseEvent) => {
      if (event.defaultPrevented || !onOpenTarget || !(event.target instanceof Element)) return
      const link = event.target.closest("a[href]")
      const target = openTargetFromUrl(link?.getAttribute("href") ?? "")
      if (!target) return
      event.preventDefault()
      onOpenTarget(target)
    }
    const messageText = React.useMemo(() => getMessagesText([message]), [message])
    const editMessage = () => {
      const draft = composerDraftFromSentParts(message.parts)
      onEditUserMessage(message.id, draft.text, draft)
    }
    const inlineParts = React.useMemo(
      () => message.parts.filter((part) => (part.type === "text" && Boolean(part.text)) || isFileUIPart(part)),
      [message.parts],
    )
    const hasContent = inlineParts.length > 0
    const menuActions: MenuAction[] = []
    if (messageText) menuActions.push(
      { type: "item", id: "copy", label: "Copy", icon: <Copy className="size-4" />, onSelect: () => navigator.clipboard.writeText(messageText) },
      { type: "item", id: "edit", label: "Edit message", icon: <Pencil className="size-4" />, disabled: readOnly, onSelect: editMessage },
    )
    menuActions.push(
      { type: "item", id: "revert", label: "Revert", icon: <Undo2 className="size-4" />, disabled: readOnly, onSelect: () => onRevertToUserMessage(message.id) },
    )

    return (
      <Message
        className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 px-2 pt-3 md:px-10"
        data-message-id={message.id}
        data-message-role={message.role}
      >
          <ActionContextMenu
            tabIndex={0}
            actions={menuActions}
            contentClassName="w-56"
            className="!select-text"
            render={
              <div
                className="group relative flex w-full flex-col items-start gap-1 !select-text"
                style={{ userSelect: "text" }}
              >
                {hasContent ? (
                  <MessageContent
                    data-said-by-you="" className="max-w-full rounded-none bg-transparent p-0 text-[20px] font-semibold leading-[28px] tracking-[-0.014em] text-foreground !select-text not-prose"
                    style={{ userSelect: "text" }}
                    onClick={openLink}
                  >
                    {inlineParts.map((part, index) => {
                      const chip = renderSentTokenChip(part, `chip-${index}`)
                      if (chip) return chip
                      if (part.type === "text") {
                        return (
                          <span key={`text-${index}`} className="whitespace-pre-wrap">
                            {renderUserText(part.text, highlightQuery, references)}
                          </span>
                        )
                      }
                      if (isFileUIPart(part)) {
                        const attachmentIndex = inlineParts.slice(0, index).filter(isFileUIPart).length
                        return (
                          <span
                            key={`file-${attachmentIndex}`}
                            className="mx-1 inline-flex align-middle not-prose"
                          >
                            <FileMessage part={part} tone="user" />
                          </span>
                        )
                      }
                      return null
                    })}
                  </MessageContent>
                ) : null}
                {getMessageCreated(message) === null ? null : <time className="day-time top-0 select-none truncate text-[25px] leading-[28px] tracking-[-0.02em] tabular-nums text-muted-foreground">{dayWord(getMessageCreated(message)!)}</time>}
                {waitingForStep ? <FollowUpWaitingStatus /> : null}
                <MessageActions
                  className="absolute -right-2 -top-0.5 flex items-center gap-0 rounded-[10px] bg-background opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:static pointer-coarse:opacity-100"
                >
                  <MessageTimestamp message={message} className="mx-1.5 [@container_day_(min-width:1100px)]:hidden" />
                  <CopyMessageButton messages={[message]} />
                  {!readOnly && messageText ? (
                    <MessageAction tooltip="Edit message">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Edit message"
                        onClick={editMessage}
                      >
                        <Pencil />
                      </Button>
                    </MessageAction>
                  ) : null}
                  {!readOnly ? (
                    <MessageAction tooltip="Revert">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Revert"
                        onClick={() => onRevertToUserMessage(message.id)}
                      >
                        <Undo2 />
                      </Button>
                    </MessageAction>
                  ) : null}
                </MessageActions>
              </div>
            }
          />

      </Message>
    )
  }
)

UserMessage.displayName = "UserMessage"

type MessageComponentProps = {
  message: UIMessage
  isLastMessage: boolean
  isStreaming: boolean
  isLastStep: boolean
  finalAssistantReply?: boolean
  hideReasoning?: boolean
}

const MessageComponent = React.memo(
  ({ message, isLastMessage, isStreaming, isLastStep, finalAssistantReply, hideReasoning }: MessageComponentProps) => {
    if (isSessionErrorMessage(message)) {
      return <ErrorMessage
        error={getMessagesText([message]) || "Conversation failed"}
        presentation={sessionErrorPresentationFromUIMessage(message)}
        messageId={message.id}
      />
    }

    const backgroundShellNotice = backgroundShellNoticeFromMessage(message)
    if (backgroundShellNotice) return <BackgroundTaskNotice message={message} notice={backgroundShellNotice} />
    const subagentNotice = subagentNoticeFromMessage(message)
    if (subagentNotice) return <SubagentNoticeRow message={message} notice={subagentNotice} />

    if (isEmptyMessage(message)) {
      return null
    }

    if (message.role === "assistant") {
      return (
        <AssistantMessage
          message={message}
          isLastMessage={isLastMessage}
          isStreaming={isStreaming}
          isLastStep={isLastStep}
          finalAssistantReply={finalAssistantReply}
          hideReasoning={hideReasoning}
        />
      )
    }

    return (
      <UserMessage message={message} />
    )
  }
)

MessageComponent.displayName = "MessageComponent"

const NO_WAITS: WaitInterval[] = []

type WorkingModel = { label: string; providerId?: string }

const LoadingMessage = React.memo(({ elapsedSeconds, starting, model = null }: {
  elapsedSeconds: number
  starting: boolean
  model?: WorkingModel | null
}) => {
  return (
    <Message className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 px-2 md:px-10">
      <div role={starting ? "status" : undefined} data-loading-message={starting ? "starting" : "working"} className="group/working py-1 text-sm text-muted-foreground">
        <span className="ow-text-shimmer tabular-nums">
          {starting ? "Starting…" : `Working ${formatElapsedSeconds(elapsedSeconds)}`}
        </span>
        {model ? (
          <span
            data-working-model=""
            className="opacity-0 transition-opacity duration-150 ease-out group-hover/working:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none"
          >
            <span aria-hidden="true"> · </span>
            <span className="sr-only">{t("session.reply_model_live_prefix")}</span>
            {model.providerId ? <span aria-hidden="true" data-working-model-logo="" className="mr-1 inline-flex size-3 items-center justify-center align-[-0.125em]"><ProviderIcon providerId={model.providerId} size={12} /></span> : null}
            {model.label}
          </span>
        ) : null}
      </div>
    </Message>
  )
})

LoadingMessage.displayName = "LoadingMessage"

const RECONNECTING_LAST_CONFIRMED_AFTER_MS = 120_000

export function reconnectingLastConfirmedLabel(
  lastConfirmedAt: number | null,
  now: number,
): string | null {
  if (lastConfirmedAt === null) return null
  if (now - lastConfirmedAt < RECONNECTING_LAST_CONFIRMED_AFTER_MS) return null
  return new Date(lastConfirmedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

const ReconnectingMessage = React.memo(({ lastConfirmedAt }: { lastConfirmedAt: number | null }) => {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(interval)
  }, [])
  const lastConfirmedLabel = reconnectingLastConfirmedLabel(lastConfirmedAt, now)
  return (
    <Message className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 px-2 md:px-10">
      <div
        data-loading-message="reconnecting"
        className="flex min-w-0 items-center gap-2 py-1 text-sm text-muted-foreground"
      >
        <WifiOff aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 truncate">
          Connection lost — reconnecting…
          {lastConfirmedLabel ? ` · last update ${lastConfirmedLabel}` : ""}
        </span>
      </div>
    </Message>
  )
})

ReconnectingMessage.displayName = "ReconnectingMessage"

function ErrorMessage({ error, presentation, messageId }: {
  error: string
  presentation?: EngineSessionErrorPresentation | null
  messageId?: string
}) {
  const { onResumeInterrupted, dispatchAction, sessionId, readOnly } = useMessageList()
  const retryableId = React.useContext(RetryableSessionErrorId)
  const canRetry = Boolean(messageId && messageId === retryableId)
  const display = legacyGatewaySelectionError(error) ?? presentation ?? presentEngineSessionError(error)
  const prompt = display.recoveryPrompt
  const onRetry = canRetry && !readOnly && onResumeInterrupted && prompt ? () => onResumeInterrupted(prompt) : undefined
  const interrupted = isSessionInterruption(display.kind)
  const action = readOnly ? null : sessionErrorAction(display)
  const remediationFirst = sessionErrorRemediationFirst(display.kind)
  const remedy = action ? <Button variant="ghost" size="xs" data-testid={action.testId} onClick={action.target === "model"
    ? () => openAlternativeModelPicker(sessionId)
    : () => dispatchAction(action.request)}>{action.label}</Button> : null
  return (
    <TaskRecovery title={display.title} state={interrupted ? "paused" : "failed"}
      testId={interrupted ? "session-error-interrupted" : undefined}
      description={interrupted ? display.kind === "provider-incomplete" && display.description
        ? <span data-testid="session-error-interruption-warning">{display.description}</span>
        : null : display.description}
      technicalDetails={display.technicalDetails}
      onRetry={onRetry}
      retryTestId="session-error-resume"
      beforeRetry={remediationFirst ? <>
        {remedy}
      </> : null}
      actions={remediationFirst ? null : remedy} />
  )
}

interface RetryMessageProps {
  status: RetryStatus
}

const RetryMessage = React.memo(({ status }: RetryMessageProps) => {
  const { dispatchAction } = useMessageList()
  const [seconds, setSeconds] = React.useState(() => retryDelaySeconds(status))

  React.useEffect(() => {
    let timer: number | null = null
    const update = () => {
      const nextSeconds = retryDelaySeconds(status)
      setSeconds((current) => current === nextSeconds ? current : nextSeconds)
      if (nextSeconds > 0) timer = window.setTimeout(update, 1000)
    }
    update()
    return () => {
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [status])

  const info = seconds > 0
    ? `Retrying in ${seconds}s · attempt ${status.attempt}`
    : `Retrying · attempt ${status.attempt}`
  const action = status.action
  const freeModelLimit = action?.reason === "free_tier_limit"
  const presentation = presentEngineSessionError({ name: "APIError", data: { message: status.message } })
  const reconnecting = !freeModelLimit && !action
    && ["network-unavailable", "provider-unreachable", "provider-connection-dropped"].includes(presentation.kind)
  const progress = seconds > 0 ? `Attempt ${status.attempt}, next try in ${seconds}s` : `Attempt ${status.attempt}`

  return (
    <TaskRecovery state="retrying" testId="session-retrying"
      title={reconnecting ? "Reconnecting to the model"
        : `${(freeModelLimit ? "The free starter model is busy right now" : action?.title ?? presentation.title).replace(/[.!?…]+$/, "")}. Retrying…`}
      description={freeModelLimit ? "To keep working now, connect your own model provider." : reconnecting ? progress : action?.message}
      technicalDetails={[info, presentation.technicalDetails].join("\n")}
      actions={freeModelLimit ? <Button variant="ghost" size="xs"
        onClick={() => dispatchAction({ target: "settings", action: "open", section: "providers" })}>Connect a model provider</Button>
        : action?.link ? <Button variant="ghost" size="xs" onClick={openDesktopUrl.bind(null, action.link)}>{action.label}</Button> : null} />
  )
})

RetryMessage.displayName = "RetryMessage"

const isMessageEmptyGroup = (messages: UIMessageWithIndex[]) =>
  messages.every(message => isEmptyMessage(message.message));

const getRenderableMessages = (messages: UIMessageWithIndex[]) =>
  messages.flatMap((item) => {
    const renderableMessage = getRenderableMessage(item.message);

    return renderableMessage ? [{ ...item, message: renderableMessage }] : []
  })

function getRenderableMessage(message: UIMessage) {
  const parts = message.parts.filter((part) => part.type === "text" || part.type === "file");

  return parts.length > 0 ? { ...message, parts } : null;
}

function LiveTurnReserve({ active }: { active: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const spacer = ref.current
    const list = spacer?.parentElement
    if (!spacer || !list) return
    spacer.style.height = ""
    if (!active || typeof ResizeObserver === "undefined") return
    let anchor: string | null = null
    let tallest = 0
    let releaseUntil = 0
    const measure = () => {
      const groups = list.querySelectorAll(":scope > [data-thread-group], :scope > [data-thread-placeholder]")
      const last = groups[groups.length - 1]
      if (!last || last.hasAttribute("data-thread-placeholder")) return
      const box = spacer.getBoundingClientRect()
      const span = box.top - last.getBoundingClientRect().top
      const group = last.getAttribute("data-thread-group")
      if (group !== anchor) {
        tallest = span
        anchor = group
      }
      tallest = performance.now() < releaseUntil ? span : Math.max(tallest, span)
      const view = list.closest("[data-thread-scroll]")?.clientHeight || window.innerHeight
      const reserve = Math.min(Math.max(0, tallest - span), view / 2)
      if (Math.abs(reserve - box.height) > 0.5) spacer.style.height = reserve > 0 ? `${reserve}px` : ""
    }
    const release = () => { releaseUntil = performance.now() + 500 }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    list.addEventListener("pointerdown", release)
    list.addEventListener("keydown", release)
    return () => {
      observer.disconnect()
      list.removeEventListener("pointerdown", release)
      list.removeEventListener("keydown", release)
      spacer.style.height = ""
    }
  }, [active])
  return <div ref={ref} aria-hidden="true" data-live-turn-reserve="" className="-mt-2 shrink-0" style={{ overflowAnchor: "none" }} />
}

function StepRun({ label, count, children }: { label: string; count?: string | null; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false)

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex w-full flex-col gap-2">
      <div className="mx-auto flex w-full max-w-3xl px-2 md:px-10">
        <CollapsibleTrigger
          className="group flex min-h-6 min-w-0 cursor-pointer select-none items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
          aria-label={`${label}${count ? `, ${count}` : ""}. ${open ? "Hide steps" : "Show steps"}`}
          data-testid="completed-work-rail"
        >
          <span className="text-start">{label}</span>
          <TrailingChevron open={open} />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 ease-out data-starting-style:h-0 data-ending-style:h-0 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none [&[hidden]:not([hidden='until-found'])]:hidden">
        <div className="contents">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}

interface AssistantMessageGroupProps {
  items: UIMessageWithIndex[]
  isLastGroup: boolean
  isStreaming: boolean
}

function isMcpAppFramePart(part: UIMessage["parts"][number]): part is DynamicToolUIPart {
  return part.type === "dynamic-tool"
    && (part.state === "output-available" || part.state === "output-error")
    && hasPreservedMcpAppResult(part)
}

function collectAnsweredQuestions(items: UIMessageWithIndex[]) {
  return items.flatMap(({ message }) => message.role !== "assistant" || isSessionErrorMessage(message) ? [] : message.parts.flatMap((part) =>
    isToolUIPart(part) && isQuestionToolPart(part) && questionToolAnswers(part) ? [part] : []))
}

function collectMcpAppParts(items: UIMessageWithIndex[]): DynamicToolUIPart[] {
  const parts = new Map<string, DynamicToolUIPart>()
  for (const item of items) {
    if (item.message.role !== "assistant" || isSessionErrorMessage(item.message)) continue
    for (const part of item.message.parts) {
      if (isMcpAppFramePart(part)) parts.set(part.toolCallId, part)
    }
  }
  return [...parts.values()]
}

function MessageGroup({
  items,
  isLastGroup,
  isStreaming,
}: AssistantMessageGroupProps) {
  const { onForkAtMessage, forkingMessageId, showThinking, readOnly, resolveReplyModelTitle, sessionId } = useMessageList()
  const lastItem = items[items.length - 1]
  const lastRealItem = items.findLast((item) => !isSessionErrorMessage(item.message))
  const parentActive = React.useContext(ParentRunActiveContext)
  const isLiveGroup = isStreaming && isLastGroup
  const computerHistory = React.useMemo(() => collectComputerSessionHistory(items.map(item => item.message), { thinking: showThinking }), [items, showThinking])
  const computerWorking = useComputerSessionHistoryStore(state => Boolean(state.working[sessionId]))
  const crewMembers = useComputerCrew(sessionId, isLastGroup && isElectronRuntime() && !readOnly)
  const crew = React.useMemo(() => crewMembers.length ? { members: crewMembers, onOpen: (member: { sessionId: string }) => {
    const history = useComputerSessionHistoryStore.getState()
    history.setAgent(sessionId, member.sessionId)
    history.setWatching(sessionId, true)
  } } : undefined, [crewMembers, sessionId])
  const savedFileActions = React.useMemo(() => isElectronRuntime() && !readOnly ? desktopSavedFileActions(sessionId) : undefined, [readOnly, sessionId])
  const watchingComputer = useComputerSessionHistoryStore(state => Boolean(state.watching[sessionId]))
  const mcpAppParts = React.useMemo(() => collectMcpAppParts(items), [items])
  const inlineResults = React.useMemo(() => {
    const results = new Map<string, DynamicToolUIPart>()
    for (const part of mcpAppParts) {
      if (part.state !== "output-available" || !inlineMcpAppLaunch(part) || isFailedStep(part)) continue
      results.set(part.toolCallId, part)
    }
    return results
  }, [mcpAppParts])
  if (!lastItem || isMessageEmptyGroup(items)) {
    return null;
  }

  const renderableItems = getRenderableMessages(items)
  const lastTextMessage = items.findLast(item => getLastTextPart(item.message))
  const replyText = getMessagesText(renderableItems.map((item) => item.message))
  const replyMenuActions: MenuAction[] = []
  if (lastTextMessage && !isStreaming) {
    if (replyText) replyMenuActions.push(
      { type: "item", id: "copy", label: "Copy", icon: <Copy className="size-4" />, onSelect: () => navigator.clipboard.writeText(replyText) },
    )
    if (lastRealItem && onForkAtMessage) replyMenuActions.push(
      { type: "item", id: "branch", label: forkingMessageId === lastRealItem.message.id ? "Branching..." : "Branch into a new conversation", icon: <Split className="size-4 rotate-90" />, disabled: Boolean(forkingMessageId), onSelect: () => onForkAtMessage(lastRealItem.message.id) },
    )
  }
  const replyModelMessage = items.findLast(item => item.message.role === "assistant" && replyModelLabel(item.message, resolveReplyModelTitle))?.message
  const resolvedReplyModel = replyModelMessage ? replyModelLabel(replyModelMessage, resolveReplyModelTitle) : null
  const replyModelProviderId = replyModelMessage ? replyModelProvider(replyModelMessage, resolvedReplyModel) : undefined
  const transcript = items
  let stepCount = 0
  const hasInlineResult = (message: UIMessage) => message.parts.some(part => isToolUIPart(part) && inlineResults.has(part.toolCallId))
  while (stepCount < transcript.length && !getRenderableMessage(transcript[stepCount].message) && !hasInlineResult(transcript[stepCount].message)) {
    stepCount += 1
  }
  let stepItems = transcript.slice(0, stepCount)
  let proseItems = transcript.slice(stepCount)
  const firstProse = proseItems[0]
  const splitAtAnswer = !inlineResults.size && !isLiveGroup
  if (splitAtAnswer && firstProse && firstProse.message.role === "assistant" && !isSessionErrorMessage(firstProse.message)) {
    const split = splitTurnAtAnswer(firstProse.message)
    if (split) {
      stepItems = [...stepItems, { index: firstProse.index, message: split.steps }]
      proseItems = [{ index: firstProse.index, message: split.answer }, ...proseItems.slice(1)]
    }
  }
  const appFrame = (part: DynamicToolUIPart) => (
    <Message
      key={`mcp-app-${part.toolCallId}`}
      className="mx-auto flex w-full max-w-3xl flex-col px-2 empty:hidden md:px-10"
    >
      <McpAppFrame part={part} />
    </Message>
  )
  const stepsStartedAt = stepItems.length > 0 ? getMessageCreated(stepItems[0].message) : null
  const stepsEndedAt = getMessageCompleted(lastItem.message) ?? getMessageCreated(lastItem.message)

  const proseReasoning = proseItems.flatMap((item) =>
    item.message.role === "assistant" && !isSessionErrorMessage(item.message)
      ? getAssistantRenderGroups(item.message.parts, showThinking).flatMap((group, groupIndex) =>
        group.kind === "reasoning"
          ? [{ key: JSON.stringify(["reasoning", item.message.id, groupIndex]), text: group.text, isStreaming: group.isStreaming, durationMs: group.durationMs }]
          : []
      )
      : []
  )
  const stepRowCount =
    stepItems.reduce(
      (total, item) =>
        total +
        (item.message.role === "assistant" && !isSessionErrorMessage(item.message)
          ? getAssistantRenderGroups(withoutComputerHistory(item.message.parts, computerHistory), showThinking).reduce(
            (rows, group) => rows + (group.kind === "tool-aggregate" ? group.parts.length + group.thoughts.length : 1),
            0
          )
          : 1),
      0
    ) + proseReasoning.length + (isLiveGroup ? 0 : 0)
  const stepRunLabel =
    stepsStartedAt !== null && stepsEndedAt !== null && stepsEndedAt > stepsStartedAt
      ? `Took ${formatToolCallDuration(stepsEndedAt - stepsStartedAt)}`
      : stepRowCount === 1
        ? "1 step"
        : `${stepRowCount} steps`
  const collapseSteps =
    !isLiveGroup && (stepItems.length > 0) && stepRowCount >= COLLAPSED_STEP_RUN_MIN_ROWS
    && !stepsNeedAttention(stepItems, turnAnswered(proseItems))
  const answeredQuestions = collapseSteps ? collectAnsweredQuestions(stepItems) : []
  const answeredQuestionIds = answeredQuestions.length > 0 ? new Set(answeredQuestions.map((part) => part.toolCallId)) : NO_PINNED_QUESTIONS
  const replyStartedAt = stepsStartedAt ?? (lastRealItem ? getMessageCreated(lastRealItem.message) : null)
  const stepCountLabel = stepRowCount ? `${stepRowCount} ${stepRowCount === 1 ? "step" : "steps"}` : null
  const replyWorkedLabel = replyStartedAt !== null && stepsEndedAt !== null && stepsEndedAt > replyStartedAt
    ? `Took ${formatToolCallDuration(stepsEndedAt - replyStartedAt)}`
    : null
  const replySummaryLabel = replyWorkedLabel
    ? `${replyWorkedLabel}${stepCountLabel ? ` · ${stepCountLabel}` : ""}`
    : stepRowCount ? stepRunLabel : ""
  const foldedReasoning = collapseSteps
    ? proseReasoning.map((reasoning) => (
      <Message
        key={`folded-reasoning-${reasoning.key}`}
        className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 px-2 md:px-10"
      >
        <ReasoningBlock disclosureKey={reasoning.key} text={reasoning.text} isStreaming={reasoning.isStreaming} durationMs={reasoning.durationMs} />
      </Message>
    ))
    : []

  const renderItem = (item: UIMessageWithIndex, groupIndex: number, hideReasoning?: boolean, finalAssistantReply?: boolean) => {
    const isLastMessage = isLastGroup && item.index === lastItem.index

    return (
      <div key={item.message.id} className="[&:not(:has(:is(span,p,img,svg,button,pre,a,li,iframe,video,canvas,input,textarea,hr,table)))]:hidden">
        <MessageComponent
          message={item.message}
          isLastMessage={isLastMessage}
          isStreaming={isLastMessage && isStreaming}
          isLastStep={groupIndex === items.length - 1}
          finalAssistantReply={finalAssistantReply}
          hideReasoning={hideReasoning}
        />
      </div>
    )
  }

  const renderItems = (slice: UIMessageWithIndex[], offset: number, hideReasoning?: boolean, finalReply = false) => {
    const nodes: React.ReactNode[] = []
    let run: { parts: AnyToolPart[]; key: string } | null = null
    const flush = () => {
      if (!run) return
      nodes.push(
        <div key={`aggregate-${run.key}`}>
          <Message className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 px-2 md:px-10">
            <ToolAggregateGroup messageId={run.key} parts={run.parts} className="w-full" />
          </Message>
        </div>
      )
      run = null
    }
    slice.forEach((item, sliceIndex) => {
      if (computerHistory && item.message.role === "assistant" && !isSessionErrorMessage(item.message)
        && getAssistantRenderGroups(withoutComputerHistory(item.message.parts, computerHistory), showThinking).length === 0) return
      const aggregateParts =
        item.message.role === "assistant" && !isSessionErrorMessage(item.message)
          ? getAggregateOnlyParts(item.message, showThinking)
          : null
      if (aggregateParts) {
        if (!run) run = { parts: [], key: item.message.id }
        run.parts.push(...aggregateParts)
        return
      }
      flush()
      nodes.push(renderItem(item, offset + sliceIndex, hideReasoning, finalReply && item.message.id === lastTextMessage?.message.id))
    })
    flush()
    return nodes
  }

  const trailingActivity = Boolean(inlineResults.size)
  const replyDuration = !isLiveGroup && resolvedReplyModel && !collapseSteps && replySummaryLabel ? <div data-testid="completed-work-rail" data-completed-work-rail="open" className="mx-auto flex w-full max-w-3xl select-none px-2 md:px-10">
    <div className="flex min-h-6 items-center gap-2 text-xs text-muted-foreground">
      <span>{replyWorkedLabel ?? replySummaryLabel}</span>
    </div>
  </div> : null
  const completedActivity = collapseSteps ? (
    <StepRun
      key="activity"
      label={(resolvedReplyModel ? replyWorkedLabel : null) ?? stepRunLabel}
      count={((resolvedReplyModel ? replyWorkedLabel : null) ?? stepRunLabel).startsWith("Took") ? stepCountLabel : null}
    >
      <div className="flex flex-col gap-2">
        {renderItems(stepItems, 0)}
        {foldedReasoning}
      </div>
    </StepRun>
  ) : null

  return (
    <DevProfiler id={`MessageGroup:${lastItem.message.id}`}>
      <InlineResultsContext.Provider value={inlineResults}>
      <PinnedQuestionsContext.Provider value={answeredQuestionIds}>
      <ComputerHistoryContext.Provider value={computerHistory}>
      <ActionContextMenu
        actions={replyMenuActions}
        contentClassName="w-56"
        className="!select-text"
        render={(
          <div
            className="flex flex-col gap-2 group/message-group !select-text"
            style={{ userSelect: "text" }}
          />
        )}
      >
      {mcpAppParts.filter(part => !inlineResults.has(part.toolCallId)).map(appFrame)}
      {!trailingActivity && (completedActivity ?? replyDuration)}
      {!collapseSteps && stepItems.length > 0 && stepRowCount > 0 ? (
        <div data-live-steps="" className="flex flex-col gap-2">
          {renderItems(stepItems, 0)}
        </div>
      ) : null}
      {answeredQuestions.map((part) => (
        <Message key={`answered-question-${part.toolCallId}`} data-answered-question="" className="mx-auto flex w-full max-w-3xl flex-col px-2 md:px-10">
          <QuestionTool part={part} />
        </Message>
      ))}
      {renderItems(proseItems, stepItems.length, collapseSteps, !isLiveGroup)}
      {!isLiveGroup && !isStreaming ? <MadeFiles messages={items.map((item) => item.message)} /> : null}
      {trailingActivity && (completedActivity ?? replyDuration)}
      {computerHistory ? <Message className="mx-auto flex w-full max-w-3xl flex-col px-2 md:px-10">
        <ComputerSessionHistory key={computerHistory.id} history={computerHistory} active={isLiveGroup && parentActive} renderAction={part => <ToolMessage part={part} />}
          live={computerWorking && isLastGroup ? { watching: watchingComputer, onWatch: watching => useComputerSessionHistoryStore.getState().setWatching(sessionId, watching) } : undefined}
          fileActions={savedFileActions}
          turnEndedAt={isLiveGroup && parentActive ? null : getMessageCompleted(lastItem.message)}
          turnStartedAt={getMessageCreated(items[0]!.message) ?? null}
          crew={crew} />
      </Message> : crew ? <Message className="mx-auto flex w-full max-w-3xl flex-col px-2 md:px-10">
        <ComputerCrewCard members={crew.members} onOpen={crew.onOpen} />
      </Message> : null}
      {lastTextMessage && !isStreaming && (
        <div className="mx-auto flex w-full max-w-3xl select-none flex-wrap items-center gap-2 px-2 md:px-8">
          <div className={cn("flex items-center gap-2 transition-opacity duration-150 ease-out motion-reduce:transition-none group-hover/message-group:opacity-100 group-focus-within/message-group:opacity-100 pointer-coarse:opacity-100", forkingMessageId && forkingMessageId === lastRealItem?.message.id ? "opacity-100" : "opacity-0")}>
          <MessageActions data-testid="reply-actions" className="flex gap-0">
            <CopyMessageButton messages={renderableItems.map((item) => item.message)} />
            {lastRealItem && onForkAtMessage ? (
              <>
                <MessageAction tooltip={forkingMessageId === lastRealItem.message.id ? "Branching..." : "Branch into a new conversation"}>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={forkingMessageId === lastRealItem.message.id ? "Branching..." : "Branch into a new conversation"}
                    aria-busy={forkingMessageId === lastRealItem.message.id || undefined}
                    disabled={Boolean(forkingMessageId)}
                    onClick={() => onForkAtMessage(lastRealItem.message.id)}
                  >
                    {forkingMessageId === lastRealItem.message.id ? <LoaderCircle className="motion-safe:animate-spin" /> : <Split className="rotate-90" />}
                  </Button>
                </MessageAction>
                {forkingMessageId === lastRealItem.message.id ? <span role="status" className="sr-only">Branching...</span> : null}
              </>
            ) : null}
          </MessageActions>
           <MessageTimestamp message={lastItem.message} />
          </div>
          {!isLiveGroup && resolvedReplyModel ? <span
            data-testid="reply-model"
            className="inline-flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground dark:text-foreground/70 opacity-0 transition-opacity duration-150 ease-out motion-reduce:transition-none group-hover/message-group:opacity-100 group-focus-within/message-group:opacity-100 pointer-coarse:opacity-100"
          >
            <span className="sr-only">Replied with </span>
            {replyModelProviderId ? <span aria-hidden="true" className="flex size-3 shrink-0 items-center justify-center">
              <ProviderIcon providerId={replyModelProviderId} size={12} />
            </span> : null}
            <span className="truncate">{resolvedReplyModel}</span>
          </span> : null}
        </div>
      )}
      </ActionContextMenu>
      </ComputerHistoryContext.Provider>
      </PinnedQuestionsContext.Provider>
      </InlineResultsContext.Provider>
    </DevProfiler>
  )
}

function sameMessageGroupProps(left: AssistantMessageGroupProps, right: AssistantMessageGroupProps): boolean {
  return left.isLastGroup === right.isLastGroup
    && left.isStreaming === right.isStreaming
    && left.items.length === right.items.length
    && left.items.every((item, index) => (
      item.index === right.items[index]?.index
      && item.message === right.items[index]?.message
    ))
}

const MemoizedMessageGroup = React.memo(MessageGroup, sameMessageGroupProps)

type StandaloneMessageProps = {
  message: UIMessage
  isLastMessage: boolean
  isStreaming: boolean
  isLastStep: boolean
}

const StandaloneMessage = React.memo(function StandaloneMessage(props: StandaloneMessageProps) {
  return <MessageComponent {...props} />
})

export interface RunSyncHealth {
  degraded: boolean
  lastConfirmedAt: number | null
}

interface MessageListProps {
  messages: UIMessage[]
  messageIdReplacements?: ReadonlyMap<string, string>
  runningJobs?: readonly RunningJob[]
  hideBackgroundAgentsBanner?: boolean
  status: ThreadStatus
  activityStatus: SessionActivityStatus
  retryStatus?: RetryStatus | null
  syncHealth?: RunSyncHealth
  viewport?: MessageListViewport
  sessionErrorHandled?: boolean
  trailingWaitsForPerson?: boolean
}

export function shouldShowMessageListLoading(status: ThreadStatus, messageCount: number) {
  return status === "streaming" || (status === "submitted" && messageCount > 0)
}

export function shouldShowRunReconnecting(status: ThreadStatus, syncDegraded: boolean) {
  if (!syncDegraded) return false
  return status === "submitted" || status === "streaming" || status === "retrying"
}

export function MessageList({ messages, messageIdReplacements, status, activityStatus, retryStatus, syncHealth, viewport, sessionErrorHandled = false, trailingWaitsForPerson = false, runningJobs, hideBackgroundAgentsBanner = false }: MessageListProps) {
  const { workspaceId, sessionId, onStopSubagentSession, resolveReplyModelTitle } = useMessageList()
  const workingModel = React.useMemo<WorkingModel | null>(() => {
    const lastUser = messages.findLastIndex((message) => message.role === "user")
    const reply = messages.slice(lastUser + 1).findLast((message) => message.role === "assistant")
    const label = reply ? replyModelLabel(reply, resolveReplyModelTitle) : null
    if (!reply || !label) return null
    const providerId = replyModelProvider(reply, label)
    return providerId ? { label, providerId } : { label }
  }, [messages, resolveReplyModelTitle])
  const [stoppingBackground, setStoppingBackground] = React.useState(false)
  const workspace = useWorkspaceMaybe()
  const tasks = React.useMemo(() => activeDelegatedTasks(messages), [messages])
  const delegatedIds = React.useMemo(() => [...new Set(messages.flatMap(message => message.parts)
    .filter(isToolUIPart).filter(isTaskToolPart).map(taskChildSessionId).filter((id): id is string => Boolean(id)))], [messages])
  const runningHelperIds = useRunningSubagentIds(workspaceId, delegatedIds, runningJobs)
  const backgroundCount = runningHelperIds.length
  const foregroundHelperIds = React.useMemo(() => [...new Set(messages.flatMap(message => message.parts)
    .filter(isToolUIPart).filter(isTaskToolPart).filter(part => part.input?.background !== true)
    .map(taskChildSessionId).filter((id): id is string => Boolean(id)))], [messages])
  const runWaits = useSessionActivityStore(useShallow(state => [sessionId, ...foregroundHelperIds]
    .map(id => state.recordsByWorkspaceId[workspaceId]?.[id]?.waits ?? NO_WAITS)))

  const [observedAt] = React.useState(() => Date.now())
  const lastProgressAt = useSessionActivityStore((state) => {
    const records = state.recordsByWorkspaceId[workspaceId]
    const own = records?.[sessionId]
    return lastTaskProgressAt(Math.max(own?.runStartedAt || observedAt, own?.lastProgressAt ?? 0), tasks, records)
  })
  const childBlocked = useSessionActivityStore((state) => tasks.some((part) => {
    const id = taskChildSessionId(part)
    const child = id ? state.recordsByWorkspaceId[workspaceId]?.[id] : undefined
    return (child?.waitingPermissionIds.length ?? 0) > 0 || (child?.waitingQuestionIds.length ?? 0) > 0
      || child?.compacting || child?.retrying
  }))
  const isStreaming = status === "streaming" || status === "retrying"
  const runActive = status === "streaming" || status === "retrying"
  const appRunActive = runActive || activityStatus === "thinking" || activityStatus === "responding" || activityStatus === "compacting" || activityStatus === "waiting"
  const syncDegraded = syncHealth?.degraded === true
  const activityActive = runActive || tasks.length > 0
  const runStartedAtRef = React.useRef<number | null>(null)
  const [runElapsedSeconds, setRunElapsedSeconds] = React.useState(0)
  const inferredRunStartedAt = React.useMemo(() => runActive ? getRunStartedAt(messages) : null, [messages, runActive])
  const runStartedAt = runActive
    ? inferredRunStartedAt
    : null
  React.useEffect(() => {
    if (!activityActive) {
      runStartedAtRef.current = null
      setRunElapsedSeconds(0)
      return
    }
    if (runStartedAt !== null) runStartedAtRef.current = runStartedAt
    else if (runStartedAtRef.current === null) runStartedAtRef.current = Date.now()
    if (syncDegraded) return
    const waits = runWaits.flat()
    const updateElapsed = () => {
      const startedAt = runStartedAtRef.current
      if (startedAt === null) return
      const now = Date.now()
      setRunElapsedSeconds(Math.max(0, Math.floor((now - startedAt - getWaitedMs(waits, startedAt, now)) / 1000)))
    }
    updateElapsed()
    const interval = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(interval)
  }, [activityActive, runStartedAt, syncDegraded, runWaits])
  const latestUserMessageId = React.useMemo(() => messages.findLast((message) => message.role === "user")?.id, [messages])
  const visibleMessages = React.useMemo(() => dedupeRenderedTurnErrors(joinRecoveredReplies(withoutSilentSteps(messages))), [messages]);
  const items = React.useMemo(() => groupMessages(visibleMessages), [visibleMessages]);
  const lastVisibleIndex = visibleMessages.length - 1;
  const error = useSessionErrorMessage();
  const hasSessionErrorMessage = React.useMemo(() => messages.some(isSessionErrorMessage), [messages])
  const latestAssistantToolParts = React.useMemo(
    () => collectLatestAssistantToolParts(messages),
    [messages],
  )
  const waiting = activityStatus === "waiting" || activityStatus === "compacting" || childBlocked
  const showReconnecting = !waiting && !retryStatus && shouldShowRunReconnecting(status, syncDegraded)
  const noNewActivity = hasNoNewActivity({
    active: activityActive && activityStatus !== "error", waiting, retrying: status === "retrying" || Boolean(retryStatus),
    disconnected: syncDegraded, lastProgressAt, now: Date.now(),
  })
  const showLoading = !waiting && !showReconnecting
    && shouldShowMessageListLoading(status, messages.length)
  const baseUrl = workspace?.engineUrl
  React.useEffect(() => {
    if (!noNewActivity || !baseUrl) return
    void revalidateWorkspaceSessionSync({ workspaceId, baseUrl })
  }, [noNewActivity, workspaceId, sessionId, baseUrl])
  const currentToolCallIds = React.useMemo(
    () => new Set(latestAssistantToolParts.map((part) => part.toolCallId)),
    [latestAssistantToolParts],
  )

  return (
    <RetryableSessionErrorId.Provider value={status === "ready" ? latestSessionErrorMessage(visibleMessages)?.id : undefined}>
    <ParentRunActiveContext.Provider value={appRunActive}>
    <CurrentToolLifecycleProvider
      activityStatus={activityStatus}
      currentToolCallIds={currentToolCallIds}
    >
      <ProgressiveMessageList
        groups={items}
        groupKeyReplacements={messageIdReplacements}
        priorityMessageId={latestUserMessageId}
        viewport={viewport}
        className="@container/message-list"
        getGroupKey={(item) => isMessageGroup(item) ? item.messages[0]?.message.id ?? "empty-assistant-group" : item.message.id}
        getMessageIds={(item) => isMessageGroup(item) ? [...item.messages.flatMap(({ message }) => [message.id, `${message.id}:steps`])] : [item.message.id]}
        header={messages.length === 0 && <TaskSuggestions className="mx-auto w-full max-w-3xl shrink-0 px-3 pb-3 md:px-5 md:pb-5 grow" />}
        renderGroup={(item) => {
        if (isMessageGroup(item)) {
          const isLastGroup = item.messages.at(-1)?.index === lastVisibleIndex
          return (
            <MemoizedMessageGroup
              key={item.messages[0]?.message.id ?? "empty-assistant-group"}
              items={item.messages}
              isLastGroup={isLastGroup}
              isStreaming={isStreaming && isLastGroup}
            />
          )
        }

        const isLastMessage = item.index === lastVisibleIndex
        const isLastStep =
          !visibleMessages[item.index + 1] || visibleMessages[item.index + 1].role !== item.message.role

        return (
          <StandaloneMessage
            key={item.message.id}
            message={item.message}
            isLastMessage={isLastMessage}
            isStreaming={isLastMessage && isStreaming}
            isLastStep={isLastStep}
          />
        )
        }}
      >
        {!hideBackgroundAgentsBanner && !runActive && backgroundCount > 0 && <div data-background-agents className="mx-auto flex w-full max-w-3xl items-center gap-3 px-2 py-2 text-sm text-muted-foreground md:px-10">
          <span>{syncDegraded ? "Background activity — reconnecting…" : `${backgroundCount} ${backgroundCount === 1 ? "agent" : "agents"} running`}</span>
          {onStopSubagentSession && !syncDegraded ? (
            <button
              type="button"
              disabled={stoppingBackground}
              className="cursor-pointer text-xs text-muted-foreground/70 underline-offset-2 transition-colors hover:text-foreground hover:underline disabled:cursor-default disabled:opacity-50"
              onClick={() => {
                setStoppingBackground(true)
                void Promise.allSettled(runningHelperIds.map((id) => Promise.resolve().then(() => onStopSubagentSession(id))))
                  .finally(() => setStoppingBackground(false))
              }}
            >
              {stoppingBackground ? "Stopping…" : backgroundCount === 1 ? "Stop" : "Stop all"}
            </button>
          ) : null}
        </div>}
        {showLoading && <div data-working-fallback=""><LoadingMessage elapsedSeconds={runElapsedSeconds} starting={status === "submitted"} model={workingModel} /></div>}
        {showReconnecting && <ReconnectingMessage lastConfirmedAt={syncHealth?.lastConfirmedAt ?? null} />}
        {retryStatus ? <RetryMessage status={retryStatus} /> : null}
        {error && !hasSessionErrorMessage && !sessionErrorHandled ? <ErrorMessage error={error} /> : null}
        {trailingWaitsForPerson ? null : <LiveTurnReserve key={sessionId} active={runActive || status === "submitted"} />}
      </ProgressiveMessageList>
    </CurrentToolLifecycleProvider>
    </ParentRunActiveContext.Provider>
    </RetryableSessionErrorId.Provider>
  )
}
