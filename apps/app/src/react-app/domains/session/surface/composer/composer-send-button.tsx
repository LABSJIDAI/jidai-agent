import type { PointerEventHandler } from "react";
import { ArrowUp, LoaderCircle, Square } from "@/brand/icons";

export type ComposerSendButtonMode = "send" | "stop" | "stopping" | "preparing";

export function ComposerSendButton({
  mode,
  label,
  disabled,
  ready,
  onClick,
  onPointerDown,
}: {
  mode: ComposerSendButtonMode;
  label: string;
  disabled: boolean;
  ready: boolean;
  onClick?: () => void;
  onPointerDown?: PointerEventHandler<HTMLButtonElement>;
}) {
  const busy = mode === "stopping" || mode === "preparing";
  const iconMotion = "col-start-1 row-start-1 transition-[opacity,scale] duration-150 ease-out motion-reduce:transition-none motion-reduce:scale-100";
  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-busy={busy || undefined}
      className={`inline-flex h-9 max-h-9 w-9 shrink-0 items-center justify-center rounded-[12px] transition-[background-color,color,scale] duration-150 ease-out enabled:active:scale-95 motion-reduce:enabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none motion-reduce:scale-100 ${
        mode === "stopping"
          ? "cursor-wait bg-foreground text-background"
          : mode === "stop"
            ? "bg-foreground text-background hover:bg-foreground/85"
            : !ready || disabled || mode === "preparing"
              ? "bg-foreground/[.08] text-muted-foreground"
              : "bg-[var(--sun)] text-[var(--on-sun)] hover:brightness-105"
      }`}
      title={label}
    >
      <span className="grid place-items-center" aria-hidden="true">
        <span className={`${iconMotion} ${busy ? "scale-100 opacity-100" : "scale-75 opacity-0"}`}>
          <LoaderCircle size={15} className={busy ? "animate-spin motion-reduce:animate-none" : undefined} />
        </span>
        <Square size={12} fill="currentColor" className={`${iconMotion} ${mode === "stop" ? "scale-100 opacity-100" : "scale-75 opacity-0"}`} />
        <ArrowUp size={15} className={`${iconMotion} ${!busy && mode !== "stop" ? "scale-100 opacity-100" : "scale-75 opacity-0"}`} />
      </span>
      <span className="sr-only">{label}</span>
    </button>
  );
}
