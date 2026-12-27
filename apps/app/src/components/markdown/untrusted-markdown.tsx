import { createContext, useContext } from "react";

const UntrustedMarkdownContext = createContext(false);

export function useUntrustedMarkdown(): boolean {
  return useContext(UntrustedMarkdownContext);
}
