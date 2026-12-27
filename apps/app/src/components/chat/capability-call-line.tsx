"use client"

import { useState } from "react"
import type { DynamicToolUIPart } from "ai"
import { ChevronRight, Monitor } from "@/brand/icons"

import { jidaiAgentToolErrorText, toolErrorMessage } from "@/components/tools/error-attribution"
import { Button } from "@/components/ui/button"
import { getCapabilityCallSentence, isJidaiAgentTool, type CapabilityCallSentence } from "@/lib/capability-call"
import { shortFailureText } from "@/lib/code-mode-summary"
import { codeModeScriptError } from "@/lib/code-mode-tools"
import { JIDAI_NATIVE_TOOL, jidaiNativeFailure, jidaiNativeSentence } from "@/lib/jidai-native-activity"
import { resolveExtensionIconSrc } from "@/react-app/design-system/extension-icon-src"
import { RAIL_LINE, RAIL_ROW, TextSentenceLine } from "./activity-rail"
import { TextTechnicalDetails } from "./text-activity-details"
import { splitSentence } from "@/lib/text-activity"
import { isToolPartInFlight } from "@/lib/tool-activity"
import { cn } from "@/lib/utils"
import type { ConnectorToolIdentity } from "@/react-app/kernel/connector-tool-identity"

type CapabilityCallLineProps = {
  part: DynamicToolUIPart
  className?: string
  connector?: ConnectorToolIdentity | null
  resultUnavailable?: boolean
  statusUnknown?: boolean
  quietFailure?: boolean
  groupService?: string | null
  repeat?: number
  shimmer?: boolean
}

export const JIDAI_IDENTITY: ConnectorToolIdentity = {
  id: "jidai",
  name: "Jidai",
  iconUrl: resolveExtensionIconSrc("/jidai-sidebar-mark.svg"),
  serviceUrl: null,
  toolNamespace: null,
  connectionId: null,
}

export const COMPUTER_IDENTITY: ConnectorToolIdentity = {
  id: "computer",
  name: "Computer",
  iconUrl: null,
  serviceUrl: null,
  toolNamespace: null,
  connectionId: "computer",
}

const JIDAI_MARK_SRC = resolveExtensionIconSrc("/jidai-sidebar-mark.svg")

export function isJidaiIdentity(connector: ConnectorToolIdentity): boolean {
  if (connector.id === JIDAI_IDENTITY.id) return true
  const icon = connector.iconUrl ?? ""
  if (/\/jidai-(?:sidebar-)?mark\.svg(?:$|[?#])/.test(icon)) return true
  const host = (value: string | null | undefined) => {
    if (!value) return ""
    try { return new URL(value).hostname } catch { return "" }
  }
  return [host(connector.serviceUrl), host(connector.iconUrl)].some((name) => /(?:^|\.)openjidai\.com$/.test(name))
}

export function JidaiMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-jidai-mark=""
      className={cn("inline-block shrink-0 bg-current", className)}
      style={{ maskImage: `url("${JIDAI_MARK_SRC}")`, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center", WebkitMaskImage: `url("${JIDAI_MARK_SRC}")`, WebkitMaskSize: "contain", WebkitMaskRepeat: "no-repeat", WebkitMaskPosition: "center" }}
    />
  )
}

export function ConnectorMark({ connector }: { connector: ConnectorToolIdentity }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  const jidai = isJidaiIdentity(connector)
  const showImage = Boolean(connector.iconUrl && failedUrl !== connector.iconUrl)
  if (jidai) {
    return (
      <span data-connector-icon={connector.id} data-connector-name={connector.name} title={connector.name} aria-hidden="true" className="inline-flex size-3.5 shrink-0 items-center justify-center">
        <JidaiMark className="size-3.5 text-foreground" />
      </span>
    )
  }
  if (connector.id === COMPUTER_IDENTITY.id) {
    return (
      <span data-connector-icon={connector.id} data-connector-name={connector.name} title={connector.name} aria-hidden="true" className="inline-flex size-3.5 shrink-0 items-center justify-center">
        <Monitor className="size-3.5 text-foreground" strokeWidth={1.8} />
      </span>
    )
  }
  return (
    <span
      data-connector-icon={connector.id}
      data-connector-name={connector.name}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md",
        "size-3.5",
        !showImage && "bg-muted text-[10px] font-semibold text-foreground",
      )}
      title={connector.name}
      aria-hidden="true"
    >
      {showImage && connector.iconUrl ? (
        <img
          src={connector.iconUrl}
          alt=""
          className="size-3.5 object-contain"
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(connector.iconUrl)}
        />
      ) : (
        connector.name.charAt(0).toUpperCase()
      )}
    </span>
  )
}

function unwrapJson(value: unknown, depth = 0): unknown {
  if (depth > 4) return value
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!/^[[{]/.test(trimmed)) return value
    try {
      return unwrapJson(JSON.parse(trimmed), depth + 1)
    } catch {
      return value
    }
  }
  if (Array.isArray(value)) return value.map((entry) => unwrapJson(entry, depth + 1))
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, unwrapJson(entry, depth + 1)]))
  }
  return value
}

function formatTechnicalValue(value: unknown): string {
  const unwrapped = unwrapJson(value)
  if (typeof unwrapped === "string") return unwrapped
  try {
    return JSON.stringify(unwrapped, null, 2)
  } catch {
    return String(value)
  }
}

function scriptSource(input: unknown): { code: string } | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null
  const code = Object.entries(input).find(([key]) => key === "code")?.[1]
  return typeof code === "string" ? { code: code.trim() } : null
}

function hasInput(input: unknown): boolean {
  return input !== undefined && input !== null && !(typeof input === "object" && Object.keys(input).length === 0)
}

export function hasTechnicalDetails(part: DynamicToolUIPart): boolean {
  return Boolean(part.state === "output-error" && part.errorText.trim()) || hasInput(part.input)
    || ("output" in part && part.output !== undefined && part.output !== null && part.output !== "")
}

export function TechnicalDetailsPanel({ part }: { part: DynamicToolUIPart }) {
  const script = scriptSource(part.input)

  const input = hasInput(part.input)
  return (
    <div className="mt-1.5">
      <TextTechnicalDetails>
        <div className="flex flex-col gap-2">
          {part.state === "output-error" && part.errorText ? <p className="whitespace-pre-wrap wrap-break-word text-foreground">{part.errorText}</p> : null}
          {script ? <pre className="whitespace-pre font-mono">{script.code}</pre>
            : input ? <pre className="whitespace-pre-wrap wrap-break-word font-mono">{formatTechnicalValue(part.input)}</pre> : null}
          {"output" in part && part.output !== undefined ? <pre className="whitespace-pre-wrap wrap-break-word font-mono text-slate-9">{formatTechnicalValue(part.output)}</pre> : null}
        </div>
      </TextTechnicalDetails>
    </div>
  )
}

function RepeatCount({ count }: { count: number }) {
  return <span data-capability-repeat={count} className="shrink-0 text-xs tabular-nums text-muted-foreground">{count} times</span>
}

export function DetailsToggle({ open, onToggle, label, alwaysVisible = false }: {
  open: boolean
  onToggle: () => void
  label: string
  alwaysVisible?: boolean
}) {
  return (
    <Button type="button" variant="ghost" size="icon-xs"
      className={cn("shrink-0 text-muted-foreground/70 transition-opacity duration-150 motion-reduce:transition-none",
        open || alwaysVisible ? "opacity-100" : "opacity-0 group-hover/step:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100")}
      aria-label={`${open ? "Hide" : "Show"} technical details for ${label}`} title="Technical details"
      aria-expanded={open} onClick={onToggle} data-testid="tool-details-toggle">
      <ChevronRight aria-hidden="true" className={cn("size-3 transition-transform duration-150 ease-out motion-reduce:transition-none", open && "rotate-90")} />
    </Button>
  )
}

export function isJidaiActivity(part: DynamicToolUIPart): boolean {
  if (JIDAI_NATIVE_TOOL.test(part.toolName)) return true
  if (!isJidaiAgentTool(part.toolName) && !/^(?:(?:jidai|jidai-cloud)_|request_agent_connector_access$)/.test(part.toolName)) return false
  const input = part.input
  const name = typeof input === "object" && input !== null && "name" in input && typeof input.name === "string" ? input.name : ""
  return !/^(?:mcp|native|plugin):/.test(name)
}

function capabilityFailureReason(part: DynamicToolUIPart, reportedFailure?: string | null) {
  const error = (part.state === "output-error" ? part.errorText : reportedFailure) ?? ""
  if (!isJidaiAgentTool(part.toolName)) return shortFailureText(toolErrorMessage(error).message)
  const detail = jidaiAgentToolErrorText(error)
  return detail?.full ? detail.message : shortFailureText(detail?.message)
}

export function CapabilityCallLine({
  part,
  className,
  connector,
  statusUnknown = false,
  quietFailure = false,
  groupService = null,
  repeat = 1,
  shimmer = false,
}: CapabilityCallLineProps) {
  const [open, setOpen] = useState(false)

  const inFlight = !statusUnknown && isToolPartInFlight(part)
  const isFailed = part.state === "output-error"

  const mark = connector
    ?? (part.toolName === "bash" || part.toolName === "look"
      ? COMPUTER_IDENTITY
      : isJidaiActivity(part)
        ? JIDAI_IDENTITY
        : null)
  const nativeSentence = jidaiNativeSentence(part)
  const sentenceFor = (includeQuery: boolean): CapabilityCallSentence => nativeSentence ?? getCapabilityCallSentence(part, { includeQuery, connectionName: connector?.name })
  const reportedFailure = jidaiNativeFailure(part)

  if (isFailed && quietFailure) {
    const sentence = sentenceFor(false)
    const label = sentence.failure ?? `${sentence.past} failed`
    const quietReason = isJidaiAgentTool(part.toolName) ? capabilityFailureReason(part) : shortFailureText(codeModeScriptError(part))
    return (
      <div data-capability-call={part.toolName} className={cn(RAIL_ROW, className)}>
        <div className={RAIL_LINE}>
          <TextSentenceLine {...splitSentence(label)} mark={mark ? <ConnectorMark connector={mark} /> : null} tone="failed" className="shrink-0" />
          {quietReason ? <span data-capability-failure-reason className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={quietReason}>{quietReason}</span> : null}
          {repeat > 1 ? <RepeatCount count={repeat} /> : null}
          {hasTechnicalDetails(part) ? <DetailsToggle open={open} onToggle={() => setOpen(!open)} label={label} alwaysVisible /> : null}
        </div>
        {open ? <TechnicalDetailsPanel part={part} /> : null}
      </div>
    )
  }

  if (isFailed || reportedFailure) {
    const sentence = sentenceFor(false)
    const failureLabel = sentence.failure ?? `${sentence.past} failed`
    const reason = capabilityFailureReason(part, reportedFailure)
    return (
      <div data-capability-call={part.toolName} className={cn(RAIL_ROW, className)}>
        <div className="flex min-h-6.5 min-w-0 items-center gap-2 text-sm">
          <TextSentenceLine {...splitSentence(failureLabel)} mark={mark ? <ConnectorMark connector={mark} /> : null} tone="failed" />
          {repeat > 1 ? <RepeatCount count={repeat} /> : null}
          {hasTechnicalDetails(part) ? <DetailsToggle open={open} onToggle={() => setOpen(!open)} label={failureLabel} alwaysVisible /> : null}
        </div>
        {reason ? (
          <div className="flex min-w-0 items-center gap-3 pb-1 text-xs text-muted-foreground">
            {reason ? <span className="min-w-0 truncate" title={reason}>{reason}</span> : null}
          </div>
        ) : null}
        {open ? <TechnicalDetailsPanel part={part} /> : null}
      </div>
    )
  }

  const sentence = sentenceFor(true)
  const withoutService = (text: string) => groupService
    ? text.replace(` · ${groupService}`, "").replace(new RegExp(`^(Search(?:ed|ing)) ${groupService.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} for`), "$1 for")
    : text
  const line = withoutService(statusUnknown ? `${sentence.present}, status unavailable` : inFlight ? sentence.present : sentence.past)
  return (
    <div data-capability-call={part.toolName} className={cn(RAIL_ROW, className)}>
      <div className={RAIL_LINE}>
        <TextSentenceLine {...splitSentence(line)} mark={mark ? <ConnectorMark connector={mark} /> : null} tone={shimmer && inFlight ? "running" : "normal"} />
        {repeat > 1 ? <RepeatCount count={repeat} /> : null}
        <DetailsToggle open={open} onToggle={() => setOpen(!open)} label={line} />
      </div>
      {open ? <TechnicalDetailsPanel part={part} /> : null}
    </div>
  )
}
