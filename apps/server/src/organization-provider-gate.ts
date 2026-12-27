import { isLocalModelProviderId, localModelsAllowed, type DesktopConfig } from "@jidai/types/den/desktop-policies-runtime";

export const ORGANIZATION_PROVIDER_ID = /^(?:lpr_|ipr_|jidai$|jidai-auto$)/i;

export function organizationProviderGate(policy: DesktopConfig | undefined): ((providerId: string) => boolean) | null {
  const local = localModelsAllowed(policy);
  if (organizationAllowlistsProviders(policy)) {
    return (providerId) => ORGANIZATION_PROVIDER_ID.test(providerId)
      || (local && isLocalModelProviderId(providerId));
  }
  if (!local) return (providerId) => !isLocalModelProviderId(providerId);
  return null;
}

export function organizationAllowlistsProviders(policy: DesktopConfig | undefined): boolean {
  return policy?.allowCustomProviders === false;
}
