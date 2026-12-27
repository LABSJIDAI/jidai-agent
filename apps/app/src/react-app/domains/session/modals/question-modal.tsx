/** @jsxImportSource react */
import { useEffect, useReducer, useRef } from "react";
import type { QuestionInfo } from "@opencode-ai/sdk/v2/client";
import { Check, ChevronLeft } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { t } from "@/i18n";

export type QuestionPanelProps = {
  questions: QuestionInfo[];
  busy: boolean;
  onReply: (answers: string[][]) => unknown;
  onDismiss?: () => void;
  requestId?: string;
  shortcutActive?: boolean;
};

type QuestionState = {
  currentIndex: number;
  answers: string[][];
  currentSelection: string[];
  customInput: string;
  customAnswerActive: boolean;
  focusedOptionIndex: number;
};

type QuestionAction =
  | { type: "reset"; questionCount: number }
  | { type: "restore"; state: QuestionState }
  | { type: "setCustomInput"; value: string }
  | { type: "setCustomAnswerActive"; value: boolean }
  | { type: "setFocusedOptionIndex"; value: number }
  | { type: "moveFocusedOption"; direction: 1 | -1; optionsCount: number }
  | { type: "toggleMultipleOption"; option: string }
  | { type: "selectOption"; option: string }
  | { type: "answer"; index: number; answer: string[]; nextOptions: string[] | null }
  | { type: "back"; index: number; draft: string[]; previousOptions: string[] };

const initialQuestionState: QuestionState = {
  currentIndex: 0,
  answers: [],
  currentSelection: [],
  customInput: "",
  customAnswerActive: false,
  focusedOptionIndex: 0,
};

function questionReducer(state: QuestionState, action: QuestionAction): QuestionState {
  switch (action.type) {
    case "reset":
      return {
        currentIndex: 0,
        answers: new Array(action.questionCount).fill([]),
        currentSelection: [],
        customInput: "",
        customAnswerActive: false,
        focusedOptionIndex: 0,
      };
    case "restore":
      return action.state;
    case "setCustomInput":
      return { ...state, customInput: action.value };
    case "setCustomAnswerActive":
      return { ...state, customAnswerActive: action.value };
    case "setFocusedOptionIndex":
      return { ...state, focusedOptionIndex: action.value };
    case "moveFocusedOption":
      if (action.optionsCount <= 0) return state;
      return {
        ...state,
        focusedOptionIndex:
          (state.focusedOptionIndex + action.direction + action.optionsCount) %
          action.optionsCount,
      };
    case "toggleMultipleOption": {
      const selected = state.currentSelection.includes(action.option)
        ? state.currentSelection.filter((option) => option !== action.option)
        : [...state.currentSelection, action.option];
      return { ...state, currentSelection: selected };
    }
    case "selectOption":
      return { ...state, currentSelection: [action.option] };
    case "answer": {
      if (state.currentIndex !== action.index) return state;
      const answers = [...state.answers];
      answers[action.index] = action.answer;
      if (action.nextOptions === null) return { ...state, answers };
      return {
        ...state,
        answers,
        currentIndex: action.index + 1,
        ...pickedAndTyped(answers[action.index + 1], action.nextOptions),
      };
    }
    case "back": {
      if (state.currentIndex !== action.index || action.index === 0) return state;
      const answers = [...state.answers];
      answers[action.index] = action.draft;
      return {
        ...state,
        answers,
        currentIndex: action.index - 1,
        ...pickedAndTyped(answers[action.index - 1], action.previousOptions),
      };
    }
  }
}

function pickedAndTyped(answer: string[] | undefined, optionLabels: string[]) {
  const picked = (answer ?? []).filter((value) => optionLabels.includes(value));
  const typed = (answer ?? []).find((value) => !optionLabels.includes(value)) ?? "";
  return { currentSelection: picked, customInput: typed, customAnswerActive: typed.length > 0, focusedOptionIndex: 0 };
}

function optionLabels(question: QuestionInfo | undefined): string[] {
  return (question?.options ?? []).map((option) => option.label);
}

export function QuestionPanel(props: QuestionPanelProps) {
  const [state, dispatch] = useReducer(questionReducer, initialQuestionState);

  const advanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearAdvanceTimer = () => {
    if (advanceTimer.current !== undefined) clearTimeout(advanceTimer.current);
    advanceTimer.current = undefined;
  };

  const requestIdentity = props.requestId ?? props.questions;
  useEffect(() => {
    dispatch({ type: "reset", questionCount: props.questions.length });
    return clearAdvanceTimer;
  }, [requestIdentity]);

  const stateRef = useRef(state);
  stateRef.current = state;
  const replying = useRef(false);

  const reply = (answers: string[][]) => {
    if (replying.current) return;
    replying.current = true;
    let sent: unknown;
    try {
      sent = props.onReply(answers);
    } catch {
      replying.current = false;
      return;
    }
    void Promise.resolve(sent)
      .catch(() => {})
      .finally(() => {
        replying.current = false;
      });
  };
  const dismiss = () => {
    props.onDismiss?.();
  };

  const currentQuestion = props.questions[state.currentIndex];
  const options = currentQuestion?.options ?? [];
  const isLastQuestion = state.currentIndex === props.questions.length - 1;
  const customAnswerEnabled = currentQuestion?.custom !== false;
  const textOnly = options.length === 0;
  const customAnswerVisible =
    customAnswerEnabled &&
    (textOnly || state.customAnswerActive || state.customInput.trim().length > 0);
  const draftAnswer = () => {
    const answer = state.currentSelection.filter(Boolean);
    if (customAnswerEnabled && state.customInput.trim()) answer.push(state.customInput.trim());
    return answer;
  };

  const commitAnswer = (index: number, answer: string[]) => {
    const latest = stateRef.current;
    if (latest.currentIndex !== index || replying.current) return;
    const next = props.questions[index + 1];
    if (next) {
      dispatch({ type: "answer", index, answer, nextOptions: optionLabels(next) });
      return;
    }
    const answers = [...latest.answers];
    answers[index] = answer;
    dispatch({ type: "answer", index, answer, nextOptions: null });
    reply(answers);
  };

  const canGoBack = state.currentIndex > 0;
  const goBack = () => {
    if (!canGoBack || props.busy || replying.current) return;
    clearAdvanceTimer();
    dispatch({
      type: "back",
      index: state.currentIndex,
      draft: draftAnswer(),
      previousOptions: optionLabels(props.questions[state.currentIndex - 1]),
    });
  };

  const focusCustomInput = useRef(false);
  if (!currentQuestion) return null;

  const otherSelected = customAnswerEnabled && state.customAnswerActive;
  const questionTextId = `question-text-${props.requestId ?? "thread"}-${state.currentIndex}`;
  const described = options.some(({ description, label }) => description && description !== label);
  const controlClass = "inline-flex min-h-8 max-w-full cursor-pointer gap-2.5 text-start text-sm text-foreground in-data-now:text-[17px] in-data-now:leading-[25px] transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60";
  const choiceClass = described
    ? `${controlClass} w-full items-start rounded-lg px-2 py-2 hover:bg-muted/70 aria-checked:bg-muted`
    : `${controlClass} items-center rounded-full border border-foreground/15 px-3 py-1 hover:bg-muted aria-checked:border-foreground aria-checked:bg-muted`;
  const optionRole = currentQuestion.multiple ? "checkbox" : "radio";
  const selection = state.currentSelection.filter(Boolean);
  const tabStop = otherSelected ? options.length : Math.max(0, options.findIndex(({ label }) => selection.includes(label)));
  const indicator = (selected: boolean) => {
    if (!described) return selected && currentQuestion.multiple ? <Check aria-hidden="true" className="size-3 shrink-0" /> : null;
    return (
      <span aria-hidden="true" className={`mt-0.5 grid size-4 shrink-0 place-items-center border in-data-now:mt-1 ${currentQuestion.multiple ? "rounded-[4px]" : "rounded-full"} ${selected ? "border-foreground bg-foreground text-background" : "border-foreground/35 in-data-now:border-foreground/70"}`}>
        {selected && (currentQuestion.multiple ? <Check className="size-3" /> : <span className="size-1.5 rounded-full bg-background" />)}
      </span>
    );
  };
  const pick = (label: string, idx: number) => {
    if (props.busy) return;
    dispatch({ type: "setFocusedOptionIndex", value: idx });
    if (currentQuestion.multiple) {
      dispatch({ type: "toggleMultipleOption", option: label });
      return;
    }
    dispatch({ type: "selectOption", option: label });
    if (customAnswerEnabled) {
      dispatch({ type: "setCustomAnswerActive", value: false });
      dispatch({ type: "setCustomInput", value: "" });
    }
  };
  const pickOther = (focusInput: boolean) => {
    if (props.busy) return;
    focusCustomInput.current = focusInput;
    if (!currentQuestion.multiple) dispatch({ type: "selectOption", option: "" });
    dispatch({ type: "setCustomAnswerActive", value: true });
  };
  const threadCanProceed =
    (customAnswerEnabled && state.customInput.trim().length > 0) || selection.length > 0;
  const submitThread = () => {
    if (!threadCanProceed || props.busy) return;
    commitAnswer(state.currentIndex, draftAnswer());
  };
  return (
    <section
      className="my-2 flex w-full min-w-0 flex-col gap-3 rounded-2xl border border-foreground/15 bg-background px-4 py-3.5 text-foreground shadow-xs in-data-now:my-0 in-data-now:rounded-none in-data-now:border-0 in-data-now:bg-transparent in-data-now:px-0 in-data-now:pb-2 in-data-now:pt-0 in-data-now:shadow-none"
      data-question-variant="thread"
      aria-label={currentQuestion.header || t("common.question")}
    >
      <div id={questionTextId} className="text-[15px] font-medium leading-snug wrap-anywhere in-data-now:text-[28px] in-data-now:font-semibold in-data-now:leading-[36px] in-data-now:tracking-[-0.024em]" data-question-text="">
        {currentQuestion.question}
      </div>
      {textOnly ? null : (
        <div
          className={described ? "-mx-2 -my-1 flex flex-col gap-0.5" : "flex flex-wrap gap-1.5"}
          role={currentQuestion.multiple ? "group" : "radiogroup"}
          aria-labelledby={questionTextId}
          data-question-options=""
          onKeyDown={currentQuestion.multiple ? undefined : (event) => {
            if (props.busy || event.defaultPrevented) return;
            const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
              : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]'));
            const index = radios.findIndex((radio) => radio === event.target);
            if (index === -1) return;
            event.preventDefault();
            const next = (index + step + radios.length) % radios.length;
            radios[next]?.focus();
            const option = options[next];
            if (option) pick(option.label, next);
            else pickOther(false);
          }}
        >
          {options.map((option, idx) => {
            const selected = selection.includes(option.label);
            const description = option.description !== option.label ? option.description : "";
            const recommendation = described && option.label.match(/^(.+?)\s+\((recommended)\)$/i);
            return (
              <button
                key={`${option.label}:${idx}`}
                type="button"
                role={optionRole}
                aria-checked={selected}
                tabIndex={currentQuestion.multiple ? undefined : idx === tabStop ? 0 : -1}
                disabled={props.busy}
                onClick={() => pick(option.label, idx)}
                className={choiceClass}
              >
                {indicator(selected)}
                <span className="min-w-0 wrap-anywhere">
                  <span className={described ? "font-medium" : undefined} data-option-label="">{recommendation ? recommendation[1] : option.label}</span>
                  {recommendation && <>{" "}<span className="ms-1 text-xs font-medium text-green-11">{recommendation[2]}</span></>}
                  {description ? <>{" "}<span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground in-data-now:mt-0 in-data-now:text-[15px]" data-option-description="">{description}</span></> : null}
                </span>
              </button>
            );
          })}
          {customAnswerEnabled ? (
            <button
              type="button"
              role={optionRole}
              aria-checked={otherSelected}
              tabIndex={currentQuestion.multiple ? undefined : otherSelected ? 0 : -1}
              disabled={props.busy}
              onClick={() => pickOther(true)}
              className={choiceClass}
            >
              {indicator(otherSelected)}
              <span className="wrap-anywhere">{t("question_modal.something_else")}</span>
            </button>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-3 in-data-now:border-0 in-data-now:pt-1" data-question-actions="">
        {customAnswerVisible ? (
          <Input
            ref={(input) => {
              if (!input || !focusCustomInput.current) return;
              focusCustomInput.current = false;
              input.focus();
            }}
            type="text"
            aria-labelledby={questionTextId}
            value={state.customInput}
            disabled={props.busy}
            onChange={(event) => dispatch({ type: "setCustomInput", value: event.currentTarget.value })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.stopPropagation();
              submitThread();
            }}
            placeholder={t("question_modal.custom_answer_placeholder")}
            className="h-8 min-w-0 basis-full text-sm in-data-now:h-11 in-data-now:border-foreground/40 in-data-now:text-[16.5px]"
          />
        ) : null}
        {canGoBack ? (
          <Button variant="ghost" size="xs" disabled={props.busy} onClick={goBack} data-question-back="">
            <ChevronLeft data-icon="inline-start" />
            {t("common.back")}
          </Button>
        ) : null}
        {props.questions.length > 1 ? (
          <span className="text-xs text-muted-foreground">
            {t("question_modal.question_counter", {
              current: state.currentIndex + 1,
              total: props.questions.length,
            })}
          </span>
        ) : null}
        <div className="ms-auto flex items-center gap-2 in-data-now:ms-0 in-data-now:flex-row-reverse">
          {props.onDismiss ? (
            <Button variant="ghost" size="sm" className="text-muted-foreground in-data-now:h-11 in-data-now:px-5 in-data-now:text-[16.5px] in-data-now:text-foreground" disabled={props.busy} title={t("question_modal.dismiss_hint")} onClick={dismiss}>
              {t("question_modal.skip")}
            </Button>
          ) : null}
          <Button size="sm" className="px-4 in-data-now:h-11 in-data-now:rounded-[12px] in-data-now:px-6 in-data-now:bg-[var(--sun)] in-data-now:text-[16.5px] in-data-now:font-semibold in-data-now:text-[var(--on-sun)]" disabled={!threadCanProceed || props.busy} onClick={submitThread}>
            {isLastQuestion ? t("question_modal.custom_answer_send") : t("common.next")}
          </Button>
        </div>
      </div>
    </section>
  );

}
