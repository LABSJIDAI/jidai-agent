/** @jsxImportSource react */

const DOTS: readonly (readonly [number, number, number])[] = [[0,0,7.2],[-17.09,1.8,8.08],[-29.78,4.96,3.1],[-12.49,-13.39,9.21],[-23.37,-23.19,3.53],[2.64,-18.79,9.87],[5.07,-34.14,3.78],[16.18,-9.34,9.59],[30.03,-15.51,3.67],[15.7,6.99,8.08],[26.67,14.11,3.1]]

/** The footprint of the house gecko, in the ink of what stands around it. */
export function JidaiMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="-34.88 -45.65 70.58 70.58" fill="currentColor" width={size} height={size} className={className} role="img" aria-label="Jidai">
      {DOTS.map(([x, y, r]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={r} />)}
    </svg>
  );
}
