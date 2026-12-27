export function resolveExtensionIconSrc(iconSrc: string): string {
  if (!iconSrc.startsWith("/")) {
    return iconSrc;
  }

  const base = import.meta.env.BASE_URL || "/";
  return `${base.replace(/\/?$/, "/")}${iconSrc.replace(/^\/+/, "")}`;
}

export function resolveExtensionIconUrl(input: {
  iconSrc?: string;
  iconSlug?: string;
  serviceUrl?: string;
}): string | undefined {
  if (input.iconSrc) {
    return resolveExtensionIconSrc(input.iconSrc);
  }

  // Only what lies in the app is shown. To ask somebody else for a picture would tell them which services are used here.
  return undefined;
}
