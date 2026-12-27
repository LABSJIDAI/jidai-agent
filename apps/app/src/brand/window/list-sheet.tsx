/** @jsxImportSource react */
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

/** Shuts the list, whichever way it was opened. */
export function useShutList() {
  const { setOpen, setOpenMobile } = useSidebar();
  return () => { setOpen(false); setOpenMobile(false); };
}

/** The list lies over the window only as long as one is looking for something: it opens from the footprint and shuts on choosing. */
export function ListSheet({ children }: { children: ReactNode }) {
  const { open, openMobile, isMobile } = useSidebar();
  const shown = isMobile ? openMobile : open;
  const shut = useShutList();
  const sheet = useRef<HTMLDivElement>(null);
  const shutNow = useRef(shut);
  shutNow.current = shut;

  useEffect(() => {
    if (!shown) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>("[data-list-first]")?.focus({ preventScroll: true }));
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("[role=menu],[role=alertdialog]")) return;
      event.preventDefault();
      shutNow.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("keydown", key);
      if (sheet.current?.contains(document.activeElement)) before?.focus({ preventScroll: true });
    };
  }, [shown]);

  return createPortal(
    <div data-list-sheet={shown ? "open" : "shut"} className={cn("fixed inset-0 z-40", !shown && "pointer-events-none")} inert={!shown}>
      <div aria-hidden="true" onClick={shut} className={cn("absolute inset-0 bg-background/55 transition-opacity duration-150 motion-reduce:transition-none", shown ? "opacity-100" : "opacity-0")} />
      <div ref={sheet} role="dialog" aria-modal="true" aria-label={t("window.list")} data-sidebar="sidebar"
        className={cn("absolute inset-y-2.5 left-2.5 flex w-[336px] max-w-[calc(100vw-20px)] flex-col overflow-hidden rounded-[18px] border border-border bg-[var(--raised)] text-foreground shadow-[var(--float)] transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none",
          shown ? "translate-x-0 opacity-100" : "-translate-x-6 opacity-0")}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
