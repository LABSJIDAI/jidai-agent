/** @jsxImportSource react */
import { useEffect, useState } from "react";

/** What time it is, large, as the clock of this computer writes it. */
export function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let next = 0;
    const turn = () => { setNow(new Date()); next = window.setTimeout(turn, 60_000 - Date.now() % 60_000 + 50); };
    next = window.setTimeout(turn, 60_000 - Date.now() % 60_000 + 50);
    return () => clearTimeout(next);
  }, []);
  const parts = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).formatToParts(now);
  const half = parts.find((part) => part.type === "dayPeriod")?.value;
  return (
    <time data-now-clock dateTime={`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`} className="whitespace-nowrap text-[54px] font-semibold leading-[54px] tracking-[-0.045em] tabular-nums text-foreground">
      {parts.filter((part) => part.type !== "dayPeriod" && !(part.type === "literal" && !part.value.trim())).map((part) => part.value).join("")}
      {half ? <span className="ms-1.5 text-[18px] tracking-normal text-muted-foreground">{half}</span> : null}
    </time>
  );
}
