import { createContext } from "react";

const PanelSessionContext = createContext<(chatSessionId: string) => string>((chatSessionId) => chatSessionId);

export const PanelSessionProvider = PanelSessionContext.Provider;

