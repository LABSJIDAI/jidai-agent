/** @jsxImportSource react */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePersonal } from "@/brand/settings/use-personal";

import { t } from "@/i18n";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ComposerAttachment } from "@/app/types";
import { persistableComposerDraftText, useComposerStateStore } from "@/react-app/domains/session/surface/composer-state-store";
import { useNewTaskDraftState } from "@/react-app/domains/session/sync/draft-store";
import {
  NewTaskComposer,
  type NewTaskComposerContext,
  type NewTaskComposerHandoff,
} from "./new-task-composer";
import { consumePendingChatSeed, pendingChatSeedEvent } from "./pending-chat-seed";
import { hideEmptyHeroIntroduction } from "./empty-hero-introduction";
import { startFirstTask } from "@/app/lib/analytics";
import { Home, type HomeState } from "@/brand/home/home";

type HeroSuggestion = {
  title: string;
  description: string;
  prompt: string;
  open?: () => void;
  sample?: boolean;
};

const DEFAULT_SUGGESTIONS: HeroSuggestion[] = [
  {
    title: "Tidy my downloads",
    description: "See a plan before anything is moved.",
    prompt: "Look at my Downloads folder and suggest how to tidy it up. Show me the plan first, and move nothing before I say yes.",
  },
  {
    title: "Write a letter",
    description: "To a landlord, an airline, an office. You read it before anybody else does.",
    prompt: "Help me write a letter. Ask me first who it is for, what happened and what I want from them. Then show me the letter, and send nothing.",
  },
  {
    title: "Look something up",
    description: "Compared in a table, with links.",
    prompt: "Find three quiet hotels in Lisbon for two nights in March under €120 a night. Compare them in a table, with links.",
  },
  {
    title: "Go through a spreadsheet",
    description: "Say what is in it, and what you want to know.",
    prompt: "I have a spreadsheet to go through. Ask me for the file and what I want to know. Tell me what you would change in it before you change anything.",
  },
];

export type SessionEmptyHeroProps = {
  providerCount: number;
  busy?: boolean;
  onRunTask: (
    prompt: string,
    attachments: ComposerAttachment[],
    handoff?: NewTaskComposerHandoff,
  ) => void | Promise<void>;
  onOpenProviderAuth?: () => void;
  composer?: NewTaskComposerContext | null;
  home?: HomeState;
};

export function SessionEmptyHero(props: SessionEmptyHeroProps) {
  const persistedDraft = useNewTaskDraftState(props.composer?.draftScope, props.composer?.workspaceId, props.composer?.draftSessionId);
  const [prompt, setPromptState] = useState(() => (
    props.composer?.draftOwnerKey ? useComposerStateStore.getState().sessions[props.composer.draftOwnerKey]?.draft : undefined
  ) ?? persistedDraft.snapshot?.text ?? "");
  const promptRef = useRef(prompt);
  const restoreFocus = useRef(!props.composer?.workspaceId && Boolean(prompt));
  const sendInFlightRef = useRef(false);
  const [sendInFlight, setSendInFlight] = useState(false);
  const [composing, setComposing] = useState(false);
  const composerDockRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const hideIntroduction = hideEmptyHeroIntroduction(isMobile, composing, prompt, sendInFlight || Boolean(props.busy));

  useEffect(() => {
    const frame = restoreFocus.current ? requestAnimationFrame(() => {
      const editor = composerDockRef.current?.querySelector<HTMLElement>('[data-composer-editor][contenteditable="true"]');
      if (!editor || (document.activeElement !== document.body && document.activeElement !== editor)) return;
      editor.focus({ preventScroll: true });
      document.getSelection()?.collapse(editor, editor.childNodes.length);
    }) : undefined;
    const leaveComposer = (event: Event) => {
      if (event.target instanceof Node && !composerDockRef.current?.contains(event.target)) {
        setComposing(false);
      }
    };
    document.addEventListener("pointerdown", leaveComposer);
    document.addEventListener("focusin", leaveComposer);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", leaveComposer);
      document.removeEventListener("focusin", leaveComposer);
    };
  }, []);
  const persistPrompt = persistedDraft.save;
  const setPrompt = useCallback((value: string) => {
    setPromptState(value);
    promptRef.current = value;
    if (sendInFlightRef.current) return;
    persistPrompt({ text: persistableComposerDraftText(value), mode: "prompt" });
  }, [persistPrompt]);
  useEffect(() => {
    const seed = () => {
      if (!props.composer) return;
      const pending = consumePendingChatSeed(props.composer.destination?.parent ? props.composer.draftOwnerKey : undefined);
      if (!pending) return;
      if (pending.agent) props.composer.onSelectAgent(pending.agent);
      if (pending.draft) setPrompt(pending.draft);
      if (!props.composer.destination?.parent) window.dispatchEvent(new Event("jidai:focusPrompt"));
    };
    seed();
    window.addEventListener(pendingChatSeedEvent, seed);
    return () => window.removeEventListener(pendingChatSeedEvent, seed);
  }, [props.composer, setPrompt]);

  const needsModel = props.providerCount === 0 && Boolean(props.onOpenProviderAuth);
  const personal = usePersonal(props.home?.client);
  const mayReadMail = personal.state?.mac && !personal.state.mail && !personal.state.calendar && props.home?.abilities;
  const suggestions: HeroSuggestion[] = [
      ...(mayReadMail ? [{ title: t("home.connect_mail"), description: t("home.connect_mail_text"), prompt: "", open: props.home?.abilities }] : []),
      ...DEFAULT_SUGGESTIONS,
    ].slice(0, 4);

  const submit = async (
    resolvedPrompt: string,
    attachments: ComposerAttachment[],
    handoff?: NewTaskComposerHandoff,
  ) => {
    const trimmedPrompt = resolvedPrompt.trim();
    if ((!trimmedPrompt && !attachments.length) || props.busy) return;
    sendInFlightRef.current = true;
    setSendInFlight(true);
    try {
      const work = props.onRunTask(trimmedPrompt, attachments, handoff);
      persistedDraft.clear();
      await work;
    } catch (error) {
      sendInFlightRef.current = false;
      setSendInFlight(false);
      persistPrompt({ text: persistableComposerDraftText(promptRef.current), mode: "prompt" });
      throw error;
    }
  };

  const fillPrompt = (value: string) => {
    setPrompt(value);
    window.dispatchEvent(new Event("jidai:focusPrompt"));
  };

  const dock = (
      <div ref={composerDockRef} onFocusCapture={() => setComposing(true)} data-empty-composer-dock>
      <NewTaskComposer
        draft={prompt}
        onDraftChange={setPrompt}
        onRunTask={submit}
        busy={props.busy ?? false}
        firstTaskStarter="default"
        context={props.composer ? { ...props.composer, ...(needsModel ? { modelUnavailableMessage: "" } : {}) } : null}
      />
      </div>
  );

  return (
    <div data-chat-empty-hero className="flex min-h-full w-full min-w-0 flex-col">
      <Home state={props.home} hidden={hideIntroduction} first={needsModel ? props.onOpenProviderAuth : undefined} begin={suggestions.map((suggestion) => ({
        title: suggestion.title,
        description: suggestion.description,
        start: suggestion.open ?? (() => {
          if (suggestion.prompt) startFirstTask(suggestion.sample ? "sample" : "starter");
          fillPrompt(suggestion.prompt);
        }),
      }))}>
        {dock}
      </Home>
    </div>
  );

}
