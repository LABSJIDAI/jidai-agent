import { readDesktopDistributionInfo } from "./desktop";
import { analyticsLaunchProperties, analyticsRuntimeProperties, recordAnalyticsLaunch, createRunQualityTracker, createFeatureAnalytics, createFeatureToolObserver, createUpdateAnalytics } from "@jidai/product-analytics";
import { recordInspectorEvent } from "./app-inspector";
import { resolvePosthogKey } from "./analytics-key";

const ENV_POSTHOG_HOST = String(import.meta.env.VITE_JIDAI_POSTHOG_HOST ?? "").trim();
const ENV_APP_VERSION = String(import.meta.env.VITE_JIDAI_APP_VERSION ?? "").trim();

const DEFAULT_POSTHOG_HOST = "https://reports.invalid";

const POSTHOG_KEY = import.meta.env.VITE_JIDAI_RESTRICTED_BUILD ? "" : resolvePosthogKey(import.meta.env.VITE_JIDAI_POSTHOG_KEY, import.meta.env.DEV);
const POSTHOG_HOST = (ENV_POSTHOG_HOST || DEFAULT_POSTHOG_HOST).replace(/\/+$/, "");

const PREFS_STORAGE_KEY = "jidai.preferences";
const DISTINCT_ID_STORAGE_KEY = "jidai.analytics.distinctId";
const FLUSH_INTERVAL_MS = 10_000;
const MAX_BATCH = 50;

export type AnalyticsProperties = Record<string, string | number | boolean | null>;

type QueuedEvent = {
  event: string;
  uuid?: string;
  properties: AnalyticsProperties;
  timestamp: string;
};

const legacyQueue: QueuedEvent[] = [];
let consentEpoch = 0;
let initialized = false;
let launch: ReturnType<typeof recordAnalyticsLaunch> | undefined;
let sessionId: string | undefined;

function telemetryAllowedForInstall(): boolean {
  try {
    return readDesktopDistributionInfo().flavor !== "enterprise";
  } catch {
    return false;
  }
}

/** Nothing is counted in this app, so there is nothing to agree to either. */
export function isAnalyticsEnabled(): boolean {
  return false;
}

export function getAnalyticsDistinctId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.localStorage.getItem(DISTINCT_ID_STORAGE_KEY)?.trim();
    if (existing) return existing;
    const next = crypto.randomUUID();
    window.localStorage.setItem(DISTINCT_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return "unknown";
  }
}

export function syncAnalyticsPreference(enabled = isAnalyticsEnabled()) {
  if (typeof window === "undefined") return;
  const send = enabled && Boolean(POSTHOG_KEY) && telemetryAllowedForInstall();
  if (!send) {
    consentEpoch += 1;
    legacyQueue.length = 0;
    if (!enabled || !telemetryAllowedForInstall()) clearFirstTaskFunnel();
  }
  try {
    window.__JIDAI_ELECTRON__?.analytics?.configure(send ? {
      host: POSTHOG_HOST, key: POSTHOG_KEY, distinctId: getAnalyticsDistinctId(),
    } : null);
  } catch { }
}

function baseProperties(): AnalyticsProperties {
  initAnalytics();
  const desktop = typeof window !== "undefined" ? window.__JIDAI_ELECTRON__ : undefined;
  return {
    app_version: ENV_APP_VERSION || null,
    platform: typeof navigator === "undefined" ? null : navigator.platform || null,
    ...analyticsRuntimeProperties(
      desktop?.meta,
      import.meta.env.VITE_JIDAI_OFFICIAL_RELEASE === "1",
      typeof navigator === "undefined" ? "" : navigator.platform,
    ),
    ...(launch ? analyticsLaunchProperties(launch, Date.now(), desktop?.analytics?.launchId) : {}),
    $session_id: sessionId ?? null,
    signed_in: false,
  };
}

function reportEvent(event: string, properties: AnalyticsProperties) {
  if (!POSTHOG_KEY || !isAnalyticsEnabled()) return;
  const entry = { event, properties, timestamp: new Date().toISOString(), uuid: globalThis.crypto?.randomUUID?.() };
  const epoch = consentEpoch;
  const pushLegacy = () => {
    if (epoch !== consentEpoch || !isAnalyticsEnabled()) return;
    legacyQueue.push(entry);
    if (legacyQueue.length >= MAX_BATCH) void flushAnalytics();
  };
  const queuedInDesktop = window.__JIDAI_ELECTRON__?.analytics?.enqueue(event, properties);
  if (!queuedInDesktop) {
    pushLegacy();
    return;
  }
  void queuedInDesktop.then((queued) => {
    if (queued === false) pushLegacy();
  }).catch(() => undefined);
}

export function captureAnalyticsEvent(event: string, properties: AnalyticsProperties = {}) {
  try {
    const eventProperties = { ...baseProperties(), ...properties };
    recordInspectorEvent(`analytics.${event}`, eventProperties);
    reportEvent(event, eventProperties);
  } catch {
  }
}

export async function flushAnalytics(): Promise<void> {
  if (typeof window === "undefined" || !POSTHOG_KEY) return;
  if (!isAnalyticsEnabled()) {
    if (legacyQueue.length) syncAnalyticsPreference(false);
    return;
  }
  window.__JIDAI_ELECTRON__?.analytics?.flush();
  if (!legacyQueue.length) return;
  const batch = legacyQueue.splice(0, MAX_BATCH);
  const distinctId = getAnalyticsDistinctId();

  try {
    await fetch(`${POSTHOG_HOST}/batch/`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: POSTHOG_KEY,
        batch: batch.map((entry) => ({
          event: entry.event,
          uuid: entry.uuid,
          distinct_id:
            typeof entry.properties.distinct_id === "string"
              ? entry.properties.distinct_id
              : distinctId,
          timestamp: entry.timestamp,
          properties: entry.properties,
        })),
      }),
    });
  } catch {
  }
}

const taskRunStarts = new Map<string, number>();

export function markTaskRunStart(sessionId: string) {
  if (sessionId.trim()) taskRunStarts.set(sessionId, Date.now());
}

export function takeTaskRunStart(sessionId: string): number | null {
  const startedAt = taskRunStarts.get(sessionId);
  if (startedAt === undefined) return null;
  taskRunStarts.delete(sessionId);
  return startedAt;
}

export function initAnalytics() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  syncAnalyticsPreference();
  window.addEventListener("storage", (event) => {
    if (event.key === PREFS_STORAGE_KEY || event.key === null) syncAnalyticsPreference();
  });
  let storage: Storage | undefined;
  try { storage = window.localStorage; } catch { }
  launch = recordAnalyticsLaunch(storage);
  try { sessionId = crypto.randomUUID(); } catch { sessionId = undefined; }
  setInterval(() => void flushAnalytics(), FLUSH_INTERVAL_MS);

  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushAnalytics();
  });

}

export const taskRunQuality = createRunQualityTracker(() => typeof window === "undefined" ? undefined : window.localStorage);
export const featureAnalytics = createFeatureAnalytics(captureAnalyticsEvent);
export const observeFeatureTool = createFeatureToolObserver(featureAnalytics);
export const updateAnalytics = createUpdateAnalytics(
  () => typeof window === "undefined" ? undefined : window.localStorage,
  captureAnalyticsEvent,
);

export function captureOnboardingEvent(event: `onboarding_${string}`, properties: AnalyticsProperties = {}) {
  if (taskRunQuality.isFirstRun()) captureAnalyticsEvent(event, properties);
}

export type FirstTaskSource = "typed" | "paste" | "attachment" | "starter" | "sample";
export type FirstSubmitBlock = "model" | "auth" | "policy" | "runtime" | "attachment" | "network";
export type StarterVariant = "default" | "organization" | "library" | "none";

let firstComposer: "hidden" | "readonly" | "editable" = "hidden";
let firstAttempt: { id: string; submitted: boolean; blocked: boolean; disabled: FirstSubmitBlock | null; turns: Set<string> } | undefined;
let firstTaskAccepted = false;
const FIRST_TASK_STORAGE_KEY = "jidai.analytics.firstTask";
let firstTaskLaunch: boolean | undefined;

function clearFirstTaskFunnel() {
  firstAttempt = undefined;
  firstComposer = "hidden";
  try { window.sessionStorage.removeItem(FIRST_TASK_STORAGE_KEY); } catch { }
}

function firstTaskLaunchId() {
  return window.__JIDAI_ELECTRON__?.analytics?.launchId;
}

function saveFirstTaskFunnel() {
  const launchId = firstTaskLaunchId();
  if (!launchId) return;
  const attempt = firstAttempt && { id: firstAttempt.id, submitted: firstAttempt.submitted, blocked: firstAttempt.blocked };
  try {
    window.sessionStorage.setItem(FIRST_TASK_STORAGE_KEY, JSON.stringify({ launchId, attempt, composer: firstComposer, accepted: firstTaskAccepted }));
  } catch { }
}

function firstTaskEligible() {
  if (!isAnalyticsEnabled()) return false;
  initAnalytics();
  if (firstTaskLaunch === undefined) {
    firstTaskLaunch = launch?.runNumber === 1;
    try {
      const launchId = firstTaskLaunchId();
      const stored = JSON.parse(window.sessionStorage.getItem(FIRST_TASK_STORAGE_KEY) ?? "null");
      if (launchId && stored?.launchId === launchId) {
        firstTaskLaunch = true;
        firstTaskAccepted = stored.accepted === true;
        if (stored.composer === "readonly" || stored.composer === "editable") firstComposer = stored.composer;
        const attempt = stored.attempt;
        if (typeof attempt?.id === "string" && /^[0-9a-f-]{36}$/i.test(attempt.id)) {
          firstAttempt = { id: attempt.id, submitted: attempt.submitted === true, blocked: attempt.blocked === true, disabled: null, turns: new Set() };
        }
      }
    } catch { }
  }
  return firstTaskLaunch && !firstTaskAccepted && taskRunQuality.isFirstRun();
}

export function observeFirstComposer(editable: boolean, modelState: "ready" | "pending" | "unavailable", starterVariant: StarterVariant) {
  if (!firstTaskEligible() || firstComposer === "editable" || (firstComposer === "readonly" && !editable)) return;
  firstComposer = editable ? "editable" : "readonly";
  saveFirstTaskFunnel();
  captureOnboardingEvent("onboarding_composer_shown", { editable, model_state: modelState, starter_variant: starterVariant });
}

export function startFirstTask(source: FirstTaskSource, restoredDraft = false) {
  if (!firstTaskEligible() || firstAttempt) return;
  const id = globalThis.crypto?.randomUUID?.();
  if (!id) return;
  firstAttempt = { id, submitted: false, blocked: false, disabled: null, turns: new Set() };
  saveFirstTaskFunnel();
  captureAnalyticsEvent("first_task_started", { attempt_id: id, source, restored_draft: restoredDraft });
}

export function attemptFirstSubmit() {
  if (!firstTaskEligible() || !firstAttempt) return;
  firstAttempt.submitted = true;
  saveFirstTaskFunnel();
  captureAnalyticsEvent("first_submit_attempted", { attempt_id: firstAttempt.id });
}

export function blockFirstSubmit(reason: FirstSubmitBlock) {
  if (!firstTaskEligible() || !firstAttempt?.submitted) return;
  firstAttempt.blocked = true;
  saveFirstTaskFunnel();
  captureAnalyticsEvent("first_submit_blocked", { attempt_id: firstAttempt.id, reason });
}

export function observeFirstSubmitDisabled(reason: FirstSubmitBlock | null) {
  if (!firstTaskEligible() || !firstAttempt || firstAttempt.disabled === reason) return;
  firstAttempt.disabled = reason;
  if (reason) captureAnalyticsEvent("first_submit_disabled", { attempt_id: firstAttempt.id, reason });
}

export function captureTaskTurnEvent(event: string, properties: AnalyticsProperties) {
  const attempt = firstAttempt;
  const turn = properties.turn_id;
  const eligible = attempt && typeof turn === "string" && isAnalyticsEnabled();
  if (eligible && event === "task_message_sent" && attempt.submitted && !firstTaskAccepted && properties.origin === "composer") {
    attempt.turns.add(turn);
  }
  const correlated = eligible && attempt.turns.has(turn);
  captureAnalyticsEvent(event, correlated ? { ...properties, attempt_id: attempt.id } : properties);
  if (!correlated) {
    if (event === "task_message_accepted" && firstTaskEligible()) {
      firstTaskAccepted = true;
      saveFirstTaskFunnel();
    }
    return;
  }
  if (event === "task_message_accepted" && !firstTaskAccepted) {
    firstTaskAccepted = true;
    saveFirstTaskFunnel();
    if (attempt.blocked) captureAnalyticsEvent("first_submit_recovery", { attempt_id: attempt.id, outcome: "accepted" });
  }
  if (event === "task_send_failed" || event.startsWith("task_run_")) attempt.turns.delete(turn);
}
