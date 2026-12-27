import { createContext } from "react";

/** Providers that were switched off in the settings. Their models stay in the lists, but cannot be chosen. */
export const DisabledProvidersContext = createContext<readonly string[]>([]);
