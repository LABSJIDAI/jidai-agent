"use memo";

import { useSessionActivityStore } from "@/react-app/domains/session/status/session-activity-store"
import * as React from "react"
import type { ConnectorToolIdentity } from "@/react-app/kernel/connector-tool-identity"
import type { JidaiServerClient } from "@/app/lib/jidai-server"
import type { McpAppOrigin } from "./mcp-app-origin"
import { publicModelTitle } from "@/react-app/domains/models/model-catalog"
import type { ReplyModelTitleResolver } from "@/react-app/domains/session/sync/reply-model"
import { useModelPickerCatalogStore } from "@/react-app/domains/session/models/model-collections-store"
import type { SentMessageDraft } from "@/react-app/domains/session/surface/composer/sent-message-tokens"

interface MessageListContextValue {
  mcpAppOrigin: McpAppOrigin | null
  readOnly: boolean
  waitingFollowUpIds: readonly string[]
  workspaceId: string
  sessionId: string
  uiStateOwner?: string | null
  showThinking: boolean
  highlightQuery?: string
  developerMode: boolean
  displaySuggestions: boolean
  providerConnectedCount: number
  resolveReplyModelTitle: ReplyModelTitleResolver
  connectorIdentities: ConnectorToolIdentity[]
  syncDegraded: boolean
  dispatchAction: (action: DispatchAction) => void
  setPrompt: (prompt: string) => void
  onRevertToUserMessage: (messageId: string) => void
  onForkAtMessage?: (messageId: string) => void | Promise<void>
  forkingMessageId?: string
  onEditUserMessage: (messageId: string, text: string, draft?: SentMessageDraft) => void
  onOpenSubagentSession?: (sessionId: string) => void
  onStopSubagentSession?: (sessionId: string) => void | Promise<void>
  composerSubagentToolCallIds: ReadonlySet<string>
  onResumeInterrupted?: (recoveryPrompt: string) => void
  onRunCommand?: (command: string) => void
  onOpenLibraryDetail?: (detailId: string) => void
}

const NO_TOOL_CALL_IDS: ReadonlySet<string> = new Set()

const MessageListContext = React.createContext<MessageListContextValue | null>(null)

interface MessageListProviderProps {
  client?: JidaiServerClient
  mcpAppEngine?: "v1" | "v2"
  readOnly?: boolean
  waitingFollowUpIds?: readonly string[]
  children: React.ReactNode
  workspaceId: string
  sessionId: string
  uiStateOwner?: string | null
  showThinking: boolean
  highlightQuery?: string
  developerMode: boolean
  onRevertToUserMessage: (messageId: string) => void
  onForkAtMessage?: (messageId: string) => void | Promise<void>
  forkingMessageId?: string
  onEditUserMessage: (messageId: string, text: string, draft?: SentMessageDraft) => void
  onOpenSubagentSession?: (sessionId: string) => void
  onStopSubagentSession?: (sessionId: string) => void | Promise<void>
  composerSubagentToolCallIds?: ReadonlySet<string>
  onResumeInterrupted?: (recoveryPrompt: string) => void
  onRunCommand?: (command: string) => void
  onOpenLibraryDetail?: (detailId: string) => void
  displaySuggestions: boolean
  providerConnectedCount: number
  connectorIdentities?: ConnectorToolIdentity[]
  syncDegraded?: boolean
  dispatchAction: (action: DispatchAction) => void
  setPrompt: (prompt: string) => void
}

export type DispatchAction = {
  target: "settings"
  action: "open"
  section: "commands" | "skills" | "mcps" | "plugins" | "providers"
}

const NO_WAITING_FOLLOW_UPS: readonly string[] = []

export function MessageListProvider({
  client,
  mcpAppEngine,
  readOnly = false,
  waitingFollowUpIds = NO_WAITING_FOLLOW_UPS,
  children,
  workspaceId,
  sessionId,
  uiStateOwner,
  showThinking,
  highlightQuery,
  developerMode,
  displaySuggestions,
  providerConnectedCount,
  connectorIdentities = [],
  syncDegraded = false,
  dispatchAction,
  setPrompt,
  onRevertToUserMessage,
  onForkAtMessage,
  forkingMessageId,
  onEditUserMessage,
  onOpenSubagentSession,
  onStopSubagentSession,
  composerSubagentToolCallIds = NO_TOOL_CALL_IDS,
  onResumeInterrupted,
  onRunCommand,
  onOpenLibraryDetail,
}: MessageListProviderProps) {
  const handlersRef = React.useRef({
    dispatchAction,
    setPrompt,
    onRevertToUserMessage,
    onForkAtMessage,
    onEditUserMessage,
    onOpenSubagentSession,
    onStopSubagentSession,
    onResumeInterrupted,
    onRunCommand,
    onOpenLibraryDetail,
  })
  React.useEffect(() => {
    handlersRef.current = {
      dispatchAction,
      setPrompt,
      onRevertToUserMessage,
      onForkAtMessage,
      onEditUserMessage,
      onOpenSubagentSession,
      onStopSubagentSession,
      onResumeInterrupted,
      onRunCommand,
      onOpenLibraryDetail,
    }
  }, [
    dispatchAction,
    setPrompt,
    onRevertToUserMessage,
    onForkAtMessage,
    onEditUserMessage,
    onOpenSubagentSession,
    onStopSubagentSession,
    onResumeInterrupted,
    onRunCommand,
    onOpenLibraryDetail,
  ])
  const stableHandlers = React.useMemo(() => ({
    dispatchAction: (action: DispatchAction) => handlersRef.current.dispatchAction(action),
    setPrompt: (prompt: string) => handlersRef.current.setPrompt(prompt),
    onRevertToUserMessage: (messageId: string) => handlersRef.current.onRevertToUserMessage(messageId),
    onForkAtMessage: (messageId: string) => handlersRef.current.onForkAtMessage?.(messageId),
    onEditUserMessage: (messageId: string, text: string, draft?: SentMessageDraft) => handlersRef.current.onEditUserMessage(messageId, text, draft),
    onOpenSubagentSession: (sessionId: string) => handlersRef.current.onOpenSubagentSession?.(sessionId),
    onStopSubagentSession: (sessionId: string) => handlersRef.current.onStopSubagentSession?.(sessionId),
    onResumeInterrupted: (recoveryPrompt: string) => handlersRef.current.onResumeInterrupted?.(recoveryPrompt),
    onRunCommand: (command: string) => handlersRef.current.onRunCommand?.(command),
    onOpenLibraryDetail: (detailId: string) => handlersRef.current.onOpenLibraryDetail?.(detailId),
  }), [])
  const canForkAtMessage = Boolean(onForkAtMessage)
  const canOpenSubagentSession = Boolean(onOpenSubagentSession)
  const canStopSubagentSession = Boolean(onStopSubagentSession)
  const canResumeInterrupted = Boolean(onResumeInterrupted)
  const canRunCommand = Boolean(onRunCommand)
  const canOpenLibraryDetail = Boolean(onOpenLibraryDetail)
  const mcpAppOrigin = React.useMemo<McpAppOrigin | null>(
    () => client ? { client, workspaceId, sessionId, readOnly, ...(mcpAppEngine ? { engine: mcpAppEngine } : {}) } : null,
    [client, workspaceId, sessionId, readOnly, mcpAppEngine],
  )
  const replyModelOptions = useModelPickerCatalogStore(state => state.bySession[sessionId]?.options)
  const resolveReplyModelTitle = React.useCallback<ReplyModelTitleResolver>(
    model => {
      const option = replyModelOptions?.find(option => option.providerID === model.providerID && option.modelID === model.modelID);
      return option ? publicModelTitle(option) : undefined;
    },
    [replyModelOptions],
  )
  const value = React.useMemo(
    () => ({
      mcpAppOrigin,
      readOnly,
      waitingFollowUpIds,
      workspaceId,
      sessionId,
      uiStateOwner,
      showThinking,
      highlightQuery,
      forkingMessageId,
      developerMode,
      displaySuggestions,
      providerConnectedCount,
      resolveReplyModelTitle,
      connectorIdentities,
      syncDegraded,
      composerSubagentToolCallIds,
      ...stableHandlers,
      onForkAtMessage: canForkAtMessage ? stableHandlers.onForkAtMessage : undefined,
      onOpenSubagentSession: canOpenSubagentSession
        ? stableHandlers.onOpenSubagentSession
        : undefined,
      onStopSubagentSession: canStopSubagentSession
        ? stableHandlers.onStopSubagentSession
        : undefined,
      onResumeInterrupted: canResumeInterrupted
        ? stableHandlers.onResumeInterrupted
        : undefined,
      onRunCommand: canRunCommand ? stableHandlers.onRunCommand : undefined,
      onOpenLibraryDetail: canOpenLibraryDetail
        ? stableHandlers.onOpenLibraryDetail
        : undefined,
    }),
    [mcpAppOrigin, readOnly, waitingFollowUpIds, workspaceId, sessionId, uiStateOwner, showThinking, highlightQuery, forkingMessageId, developerMode, displaySuggestions, providerConnectedCount, resolveReplyModelTitle, connectorIdentities, syncDegraded, composerSubagentToolCallIds, stableHandlers, canForkAtMessage, canOpenSubagentSession, canStopSubagentSession, canResumeInterrupted, canRunCommand, canOpenLibraryDetail],
  )

  return (
    <MessageListContext.Provider value={value}>
      {children}
    </MessageListContext.Provider>
  )
}

export function useMessageList() {
  const context = React.useContext(MessageListContext)

  if (!context) {
    throw new Error("useMessageList must be used within a MessageListProvider")
  }

  return context
}

export function useSessionErrorMessage() {
  const { workspaceId, sessionId } = useMessageList();

  return useSessionActivityStore(state => state.getSessionError(workspaceId, sessionId));
}

export function useOptionalMessageList() {
  return React.useContext(MessageListContext)
}
