import { useState } from "react";
import { CLAUDE_AGENT_HOST_PROVIDER_ID, CLAUDE_AGENT_PROVIDER_ID, CLAUDE_CODE_NAME, claudeAgentConnected, claudeAgentProblem, type ClaudeAgentSetupState } from "@/app/lib/claude-agent";
import { Plus } from "@/brand/icons";
import { DisconnectProviderDialog } from "./audience-rows";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import type { ProviderLoadState } from "../../connections/provider-auth/store";
import { credentialHealthKey, useProviderCredentialHealth, type ProviderCredentialHealth } from "../../connections/provider-auth/credential-health";
import type { LocalProviderEngineState } from "../../connections/provider-auth/local-provider-engine-state";
import { SettingsNotice } from "../settings-section";
import { LayoutStack } from "../settings-layout";
import { SettingsPanel, SettingsPanelDescription, SettingsPanelHeading, SettingsPanelTitle } from "../shell/panel";
import { getSettingsTabLabel } from "../shell/settings-page";
import { cleanProviderSlug, LocalProviderStatus, ProviderList, ProviderMeta, ProviderRow, ProviderStatus, ProviderTile } from "./provider-rows";

import { accountMethod, type ProviderAccount } from "@/react-app/infra/provider-accounts";

export type ConnectedProvider = {
  accounts?: ProviderAccount[];
  environment?: string;
  id: string;
  name: string;
  source?: "env" | "api" | "config" | "custom";
};

export type AiSettingsViewProps = {
  claudeAgent?: ClaudeAgentSetupState;
  onOpenClaudeAgent?: () => void | Promise<void>;
  busy: boolean;
  runtimeWorkspaceId?: string | null;
  onReplaceProviderKey?: (providerId: string, account?: ProviderAccount) => void | Promise<void>;
  providerAuthBusy: boolean;
  providerStatusLabel: string;
  providerStatusStyle: string;
  providerSummary: string;
  providerLoadState: ProviderLoadState;
  onRetryProviders: () => void | Promise<void>;
  connectedProviders: ConnectedProvider[];
  disconnectingProviderId: string | null;
  providerConnectError: string | null;
  providerDisconnectStatus: string | null;
  providerDisconnectError: string | null;
  onOpenProviderAuth: () => void | Promise<void>;
  onDisconnectProvider: (providerId: string, credentialID?: string) => void | Promise<void>;
  canDisconnectProvider: (provider: ConnectedProvider) => boolean;
  disabledProviders?: { id: string; name: string }[];
  enablingProviderId?: string | null;
  onEnableProvider?: (providerId: string) => void | Promise<void>;
  localProviderStates?: ReadonlyMap<string, LocalProviderEngineState>;
};

function deviceSourceLabel(source: ConnectedProvider["source"]) {
  if (source === "api") return "API key";
  if (source === "env") return "From this computer's settings";
  return "Connected here";
}

export function AiSettingsView(props: AiSettingsViewProps) {
  const [removing, setRemoving] = useState<ConnectedProvider | null>(null);
  const healthEntries = useProviderCredentialHealth((state) => state.entries);
  const providerHealth = (providerId: string): ProviderCredentialHealth =>
    (props.runtimeWorkspaceId ? healthEntries[credentialHealthKey(props.runtimeWorkspaceId, providerId)]?.status : undefined) ?? "unverified";
  const ready = props.providerLoadState.status === "ready";
  const loading = props.providerLoadState.status === "loading" || props.providerLoadState.status === "idle";
  const error = props.providerLoadState.error;
  const local = props.connectedProviders.filter((provider) => provider.id !== CLAUDE_AGENT_PROVIDER_ID);
  const disabled = props.onEnableProvider ? props.disabledProviders ?? [] : [];
  const claudeConnected = claudeAgentConnected(props.claudeAgent);
  const claudeProblem = claudeAgentProblem(props.claudeAgent);
  const deviceCount = local.length + Number(claudeConnected);
  const rowsBusy = props.busy || props.providerAuthBusy || props.disconnectingProviderId !== null;
  const needsCredentialRecovery = (providerId: string) => (providerHealth(providerId) === "rejected"
    || !!local.find(provider => provider.id === providerId)?.accounts?.[0]?.needsAuth)
    && props.localProviderStates?.get(providerId) !== "managed_by_organization"
    && (props.localProviderStates?.get(providerId) !== "not_on_engine"
      || !!local.find(provider => provider.id === providerId)?.accounts?.length);

  return <LayoutStack>
    {removing && <DisconnectProviderDialog settings={props} removing={removing} onClose={() => setRemoving(null)} />}
    <SettingsPanel>
      <SettingsPanelHeading className="max-w-xl">
        <SettingsPanelTitle>{getSettingsTabLabel("ai")}</SettingsPanelTitle>
        <SettingsPanelDescription>Whoever makes a model reads what you write to it. Your keys stay on this computer.</SettingsPanelDescription>
      </SettingsPanelHeading>
      <Button className="shrink-0 self-start" disabled={props.busy || props.providerAuthBusy || (!ready && !props.claudeAgent)} onClick={() => void props.onOpenProviderAuth()}>
        <Plus className="size-4" />Connect a model
      </Button>
    </SettingsPanel>

    {error ? <SettingsNotice tone="error" className="flex flex-wrap items-center justify-between gap-3"><div role="alert"><p>{props.claudeAgent ? "Other provider settings could not be loaded." : error}</p>{props.connectedProviders.length ? <p>{t("settings.providers_not_refreshed")}</p> : null}</div><Button variant="outline" disabled={props.busy || loading} aria-busy={loading} onClick={() => void props.onRetryProviders()}>{t("settings.providers_retry")}</Button></SettingsNotice> : null}

    <section className="flex flex-col gap-3" aria-labelledby="ai-providers-device">
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="ai-providers-device" className="text-base font-medium text-dls-text">On this device</h2>
          {ready ? <span className="text-xs text-muted-foreground">{deviceCount === 1 ? "1 provider" : `${deviceCount} providers`}</span> : null}
        </div>
        <p className="text-sm text-muted-foreground">Works without an account. Keys you paste never leave this device and only you can disconnect them.</p>
      </div>

      {loading && !props.connectedProviders.length ? <div role="status" aria-label={t("settings.loading_providers")} className="grid gap-2">{[0, 1].map((key) => <div key={key} className="h-16 animate-pulse rounded-2xl bg-muted" />)}</div> : null}

      {claudeConnected || local.length || disabled.length ? <ProviderList>
        {claudeConnected ? <ProviderRow
          testId="local-provider-claude-agent"
          scope="device"
          tile={<ProviderTile providerId={CLAUDE_AGENT_HOST_PROVIDER_ID} name={CLAUDE_CODE_NAME} />}
          name={CLAUDE_CODE_NAME}
          status={claudeProblem ? <ProviderStatus tone="attention">Needs your sign-in</ProviderStatus>
            : props.claudeAgent?.checking ? <ProviderStatus tone="neutral">Checking</ProviderStatus>
            : props.claudeAgent?.verified ? <ProviderStatus tone="ready">Ready to use</ProviderStatus>
            : <ProviderStatus tone="neutral">Not checked yet</ProviderStatus>}
          meta={<ProviderMeta id={CLAUDE_AGENT_PROVIDER_ID} parts={[claudeProblem ? claudeProblem.message : "Claude Code login"]} />}
          actions={<>
            {claudeProblem ? <Button disabled={rowsBusy || props.claudeAgent?.busy || !props.onOpenClaudeAgent} onClick={() => void props.onOpenClaudeAgent?.()}>Sign in again</Button> : null}
            <Button variant="ghost" disabled={rowsBusy || props.claudeAgent?.busy} onClick={() => void Promise.resolve(props.onDisconnectProvider(CLAUDE_AGENT_PROVIDER_ID)).catch(() => undefined)}>{t("settings.disconnect")}</Button>
          </>}
        /> : null}
        {local.map((provider) => <ProviderRow
          key={provider.id}
          testId={`local-provider-${provider.id}`}
          scope="device"
          tile={<ProviderTile providerId={provider.id} name={provider.name} />}
          name={provider.name}
          status={needsCredentialRecovery(provider.id) && provider.accounts?.[0]?.method === "oauth"
            ? <ProviderStatus tone="attention">Sign in again</ProviderStatus>
            : <LocalProviderStatus state={provider.accounts?.length && props.localProviderStates?.get(provider.id) === "not_on_engine" ? undefined : props.localProviderStates?.get(provider.id)} credentialHealth={providerHealth(provider.id)} />}
          meta={<ProviderMeta id={cleanProviderSlug(provider.id)} parts={[provider.accounts?.[0] ? accountMethod(provider.id, provider.accounts[0]) : deviceSourceLabel(provider.source), needsCredentialRecovery(provider.id) && !provider.accounts?.length && provider.source === "env" ? "Update the environment credential, then restart the workspace." : null]} />}
          actions={needsCredentialRecovery(provider.id) && !provider.accounts?.length && provider.source === "env"
            ? <span className="text-xs text-muted-foreground" title="This key comes from your computer's settings. Change it there and open Jidai again.">Update environment</span>
            : needsCredentialRecovery(provider.id)
            ? <Button variant="outline" disabled={rowsBusy || !ready || !props.onReplaceProviderKey} onClick={() => void props.onReplaceProviderKey?.(provider.id, provider.accounts?.[0])}>{provider.accounts?.[0]?.method === "oauth" ? "Sign in again" : "Replace key"}</Button>
            : <>
              {provider.accounts?.[0]?.method === "key" && props.onReplaceProviderKey && props.localProviderStates?.get(provider.id) !== "managed_by_organization" &&
                <Button variant="outline" disabled={rowsBusy || !ready} onClick={() => void props.onReplaceProviderKey?.(provider.id, provider.accounts?.[0])}>Replace key</Button>}
              <Button variant="ghost" disabled={rowsBusy || !ready || !props.canDisconnectProvider(provider)} onClick={() => setRemoving(provider)}>{props.disconnectingProviderId === provider.id ? t("settings.disconnecting") : props.canDisconnectProvider(provider) ? t("settings.disconnect") : props.localProviderStates?.get(provider.id) === "managed_by_organization" ? "Managed" : t("settings.managed_by_env")}</Button>
            </>}
        />)}
        {disabled.map((provider) => <ProviderRow
          key={`disabled:${provider.id}`}
          testId="disabled-provider"
          scope="device"
          tile={<ProviderTile providerId={provider.id} name={provider.name} />}
          name={provider.name}
          status={<ProviderStatus tone="neutral">{t("settings.provider_disabled_badge")}</ProviderStatus>}
          meta={<ProviderMeta id={cleanProviderSlug(provider.id)} parts={[t("settings.provider_disabled_hint")]} />}
          actions={<Button variant="ghost" disabled={rowsBusy || (props.enablingProviderId ?? null) !== null} onClick={() => void props.onEnableProvider?.(provider.id)}>{props.enablingProviderId === provider.id ? t("settings.enabling_provider") : t("settings.enable_provider")}</Button>}
        />)}
      </ProviderList> : ready ? <p className="text-sm text-muted-foreground">{t("settings.no_providers_connected")}</p> : null}

      {props.providerConnectError ? <SettingsNotice tone="error">{props.providerConnectError}</SettingsNotice> : null}
      {props.providerDisconnectStatus ? <SettingsNotice>{props.providerDisconnectStatus}</SettingsNotice> : null}
      {props.providerDisconnectError ? <SettingsNotice tone="error">{props.providerDisconnectError}</SettingsNotice> : null}
    </section>

  </LayoutStack>;
}
