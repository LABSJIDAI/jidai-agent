import { useCallback, useEffect, useMemo, useState } from "react";
import type { Client } from "@/app/types";
import { useModelCatalog } from "@/react-app/domains/models/use-model-catalog";
import { openModelPickerEvent } from "@/react-app/shell/new-providers-listener";

export type UseModelPickerInput = {
  client: Client | null;
  baseUrl: string;
  workspaceRoot: string;
  onOpen?: () => void;
  onLoadError?: (error: unknown) => void;
  disabledProviders?: readonly string[];
};

function readSeenProviderIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem("jidai.seenProviderIds");
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

export function useModelPicker(input: UseModelPickerInput) {
  const { onOpen, onLoadError } = input;
  const [open, setOpenState] = useState(false);
  const [compactOpen, setCompactOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recentProviderIds, setRecentProviderIds] = useState<Set<string>>(new Set());
  const setOpen = useCallback((nextOpen: boolean) => {
    setOpenState(nextOpen);
    if (nextOpen) onOpen?.();
  }, [onOpen]);

  useEffect(() => {
    const handler = (event: Event) => {
      const ids = (event as CustomEvent<{ newProviderIds?: string[] }>).detail?.newProviderIds;
      if (ids && ids.length > 0) setRecentProviderIds(new Set(ids));
      setOpen(true);
    };
    window.addEventListener(openModelPickerEvent, handler);
    return () => window.removeEventListener(openModelPickerEvent, handler);
  }, []);

  const isNewProvider = useMemo(() => {
    const seen = readSeenProviderIds();
    return (providerId: string) => !seen.has(providerId) || recentProviderIds.has(providerId);
  }, [recentProviderIds]);
  const catalog = useModelCatalog({
    client: input.client, baseUrl: input.baseUrl, directory: input.workspaceRoot, enabled: open,
    disabledProviders: input.disabledProviders, isNewProvider,
  });
  const { catalogState } = catalog;
  useEffect(() => {
    if (catalog.error) onLoadError?.(catalog.error);
  }, [onLoadError, catalog.error]);

  return {
    catalogState,
    open,
    setOpen,
    compactOpen,
    setCompactOpen,
    query,
    setQuery,
    options: catalog.options,
    knownOptions: catalog.knownOptions,
    actionOptions: catalog.actionOptions,
    setRecentProviderIds,
  };
}
