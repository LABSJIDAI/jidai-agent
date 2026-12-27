import type { ComponentPropsWithoutRef } from "react"

import { Footprint } from "@/brand/dotted"
import { cn } from "@/lib/utils"

/** Something is under way: the toes of the footprint light one after the other. */
export function DotMatrixLoader({ className, label, ...rest }: ComponentPropsWithoutRef<"span"> & { label: string }) {
  return (
    <span {...rest} role="status" aria-label={label} title={label} className={cn("inline-flex size-3.5 shrink-0 items-center justify-center text-[var(--lamp)]", className, "text-[var(--lamp)]")}>
      <Footprint waiting className="h-full w-full" />
    </span>
  )
}
