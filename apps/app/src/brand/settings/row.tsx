/** @jsxImportSource react */
import type { ReactNode } from "react";

/** One thing to decide: what it is, what it means, and at the right what one can do about it. No frame, only room. */
export function SettingRow({ title, children, action, below }: { title: ReactNode; children?: ReactNode; action?: ReactNode; below?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold leading-[23px]">{title}</h2>
          {children ? <div className="mt-0.5 max-w-[56ch] text-[14.5px] leading-[22px] text-muted-foreground">{children}</div> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2 pt-0.5">{action}</div> : null}
      </div>
      {below}
    </section>
  );
}
