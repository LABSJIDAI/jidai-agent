/** @jsxImportSource react */
import type { ReactNode, Ref } from "react";
export function ComposerFrame({ children, panelRef, topAccessory }: {
  children: ReactNode;
  panelRef?: Ref<HTMLDivElement>;
  topAccessory?: ReactNode;
}) {
  return (
    <div data-keep-off className="relative">
      {topAccessory ? <div className="relative z-10 mb-3 empty:hidden">{topAccessory}</div> : null}
      <div ref={panelRef} data-field className="@container/composer relative overflow-visible rounded-[16px] border border-border bg-[var(--field)] transition-[border-color] focus-within:border-foreground/20 in-data-now:border-transparent">
        {children}
      </div>
    </div>
  );
}
