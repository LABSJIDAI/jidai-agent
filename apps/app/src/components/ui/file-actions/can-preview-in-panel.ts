import type { FileActionPreview } from "./types";

export function officePreviewFormat(preview: FileActionPreview, path: string) {
  if (preview === "slides" && /\.pptx$/i.test(path)) return "pptx";
  if (preview === "document" && /\.docx$/i.test(path)) return "docx";
  return null;
}

export function canPreviewInPanel({ preview, path }: { preview: FileActionPreview; path: string }): boolean {
  switch (preview) {
    case "sheet": return /\.(csv|tsv|xlsx)$/i.test(path);
    case "slides":
    case "document": return officePreviewFormat(preview, path) !== null;
    case "markdown":
    case "code":
    case "html":
    case "image":
    case "pdf":
    case "text": return true;
    default: return false;
  }
}
