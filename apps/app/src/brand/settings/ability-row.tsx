/** @jsxImportSource react */
import type { ReactNode } from "react";

import type { LucideIcon } from "@/brand/icons";

export function AbilityList({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 text-[13px] font-medium text-muted-foreground">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

/** One thing Jidai can do: its sign, its name, what it is good for, and what one can do about it. */
export function AbilityRow({ icon: Icon, name, text, action, trouble }: { icon: LucideIcon; name: string; text: string; action?: ReactNode; trouble?: string }) {
  return (
    <div className="flex min-h-[62px] items-center gap-4 py-2.5">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-[var(--raised)] text-foreground"><Icon className="size-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <div className="text-[15.5px] font-medium leading-[22px]">{name}</div>
        <div className="text-[14px] leading-[20px] text-muted-foreground">{text}</div>
        {trouble ? <p role="alert" className="mt-1 text-[14px] leading-[20px] text-[var(--hot)]">{trouble}</p> : null}
      </div>
      {action}
    </div>
  );
}
