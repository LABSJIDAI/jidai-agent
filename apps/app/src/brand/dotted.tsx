/** @jsxImportSource react */
import { forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from "react";

import { cn } from "@/lib/utils";

export type DottedIconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: string | number; absoluteStrokeWidth?: boolean };
export type DottedIcon = ForwardRefExoticComponent<DottedIconProps & RefAttributes<SVGSVGElement>>;

/** An icon on seven by seven dots. What a line would need, such as its width, says nothing here. */
export function dotted(name: string, d: string): DottedIcon {
  const Icon = forwardRef<SVGSVGElement, DottedIconProps>(({ size = 16, className, strokeWidth: _w, absoluteStrokeWidth: _a, fill: _f, stroke: _s, ...rest }, ref) => (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 7 7" width={size} height={size} fill="currentColor"
      className={cn("shrink-0", className)} aria-hidden={rest["aria-label"] ? undefined : true} data-icon-name={name} {...rest}>
      <path d={d} />
    </svg>
  ));
  Icon.displayName = name;
  return Icon;
}

/** The gecko's footprint: a palm and five toes of two dots each. */
const PALM = [0, 0, 7.2] as const;
const TOES = [
  [[-17.09, 1.8, 8.08], [-29.78, 4.96, 3.1]],
  [[-12.49, -13.39, 9.21], [-23.37, -23.19, 3.53]],
  [[2.64, -18.79, 9.87], [5.07, -34.14, 3.78]],
  [[16.18, -9.34, 9.59], [30.03, -15.51, 3.67]],
  [[15.7, 6.99, 8.08], [26.67, 14.11, 3.1]],
] as const;

export function Footprint({ className, waiting }: { className?: string; waiting?: boolean }) {
  return (
    <svg viewBox="-34 -39 68 57" className={cn("shrink-0", className)} fill="currentColor" aria-hidden="true" data-waiting={waiting ? "" : undefined}>
      <circle cx={PALM[0]} cy={PALM[1]} r={PALM[2]} />
      {TOES.map((toe, n) => <g key={n} data-toe={n}>{toe.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>)}
    </svg>
  );
}

/** While something is under way: the toes light one after the other, where others turn a ring. */
export const Waiting: DottedIcon = forwardRef<SVGSVGElement, DottedIconProps>(({ size = 16, className, strokeWidth: _w, absoluteStrokeWidth: _a, fill: _f, stroke: _s, ...rest }, ref) => (
  <svg ref={ref} viewBox="-34 -44 68 68" width={size} height={size} fill="currentColor" aria-hidden="true" data-waiting=""
    className={cn("shrink-0", className?.replace(/\b(?:motion-safe:|motion-reduce:)?animate-(?:spin|none)\b/g, ""))} {...rest}>
    <circle cx={PALM[0]} cy={PALM[1]} r={PALM[2]} />
    {TOES.map((toe, n) => <g key={n} data-toe={n}>{toe.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>)}
  </svg>
));
Waiting.displayName = "Waiting";
