/** @jsxImportSource react */

const DOTS: readonly (readonly [number, number, number])[] = [[30,-129.7,14.2],[70,-129.7,14.2],[338,-129.7,14.2],[369.9,-50,6.4],[395.4,-50,13.6],[419.5,-50,5]]

/** The name, written in one line, with the lamp's light on its dots. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="-4 -156 948.5 212" className={className} role="img" aria-label="jidai-agent">
      <path d="M30.00 -100.00V8A25 25 0 0 1 5.00 33.00H-3M70.00 -100.00V0.00M105.00 -50.00A39.5 39.5 0 1 1 184.00 -50.00A39.5 39.5 0 1 1 105.00 -50.00ZM184.00 -150.00V0.00M219.00 -50.00A39.5 39.5 0 1 1 298.00 -50.00A39.5 39.5 0 1 1 219.00 -50.00ZM298.00 -100.00V0.00M338.00 -100.00V0.00M449.50 -50.00A39.5 39.5 0 1 1 528.50 -50.00A39.5 39.5 0 1 1 449.50 -50.00ZM528.50 -100.00V0.00M568.50 -50.00A39.5 39.5 0 1 1 647.50 -50.00A39.5 39.5 0 1 1 568.50 -50.00ZM647.50 -100.00V-4A39.5 39.5 0 0 1 608.00 35.50H584.00M682.50 -50.00H761.50A39.5 39.5 0 1 0 747.39 -19.74M796.50 -100.00V0.00M796.50 -56.00A33.5 33.5 0 0 1 863.50 -56.00V0M910.50 -134.00V-24A24 24 0 0 0 934.50 0.00H940.50M887.50 -91.00H940.50" fill="none" stroke="currentColor" strokeWidth={21} strokeLinejoin="round" />
      <g fill="var(--lamp)">{DOTS.map(([x, y, r]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={r} />)}</g>
    </svg>
  );
}
