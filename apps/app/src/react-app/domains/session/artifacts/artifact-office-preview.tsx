/** @jsxImportSource react */
import type { OfficeOutline } from "@jidai/workbook";

import { ArtifactDocxPreview } from "./artifact-docx-preview";
import { ArtifactPptxPreview } from "./artifact-pptx-preview";

type OfficeFormat = OfficeOutline["kind"];

export function ArtifactOfficePreview({ format, bytes }: { format: OfficeFormat; bytes: ArrayBuffer }) {
  if (format === "pptx") return <ArtifactPptxPreview bytes={bytes} />;
  return <ArtifactDocxPreview bytes={bytes} />;
}
