"use client"

import type * as React from "react"
import { ChevronRight } from "@/brand/icons"

import { cn } from "@/lib/utils"

export const RAIL_ROW = "group/step -my-1 min-w-0"
export const RAIL_LINE = "flex min-h-6.5 min-w-0 items-center gap-2 text-sm text-muted-foreground"

export function TrailingChevron({ open }: { open: boolean }) {
  return (
    <ChevronRight
      aria-hidden="true"
      data-text-rail-chevron=""
      className={cn("size-3 shrink-0 text-muted-foreground/70 transition-transform duration-150 ease-out motion-reduce:transition-none", open && "rotate-90")}
    />
  )
}

export function RailMeta({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("shrink-0 text-[11px] text-muted-foreground/80", className)}>{children}</span>
}

export function TextSentenceLine({ verb, object, mark, title, tone = "normal", className }: {
  verb: string
  object?: string
  mark?: React.ReactNode
  title?: string
  tone?: "normal" | "running" | "failed" | "waiting"
  className?: string
}) {
  return (
    <span
      data-text-step=""
      data-text-step-tone={tone}
      title={title}
      className={cn("min-w-0 truncate", className)}
    >
      <span className={cn(tone === "waiting" ? "text-[var(--hot)]" : tone === "running" ? "text-foreground" : "text-muted-foreground")}>{verb}</span>
      {mark ? <span data-text-rail-mark="" className="ms-1 inline-flex align-[-0.2em]">{mark}</span> : null}
      {object ? <span className="text-slate-9">{` ${object}`}</span> : null}
    </span>
  )
}
