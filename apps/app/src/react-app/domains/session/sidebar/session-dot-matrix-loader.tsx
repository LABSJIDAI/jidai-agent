/** @jsxImportSource react */
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

type SessionDotMatrixLoaderProps = {
  label: string;
};

export function SessionDotMatrixLoader({ label }: SessionDotMatrixLoaderProps) {
  return (
    <DotMatrixLoader
      data-session-loading-indicator
      label={label}
      className="text-sidebar-foreground"
    />
  );
}
