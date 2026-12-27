import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

function Page({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("relative h-dvh bg-background text-foreground", className)}
      {...props}
    />
  );
}

function PageTitlebarRegion({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("window-titlebar fixed inset-x-0 top-0 z-20 electron:titlebar-drag", className)}
      {...props}
    />
  );
}

export { Page, PageTitlebarRegion };
