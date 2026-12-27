export const DESKTOP_NOTIFICATION_PREFERENCE_VALUES = ["off", "important", "all"] as const;

export type DesktopNotificationPreference =
  (typeof DESKTOP_NOTIFICATION_PREFERENCE_VALUES)[number];

/** It stands still until the person has answered. Whoever looks at something else has to hear of it. */
export const DEFAULT_DESKTOP_NOTIFICATION_PREFERENCE: DesktopNotificationPreference = "important";

export function isDesktopNotificationPreference(
  value: unknown,
): value is DesktopNotificationPreference {
  return value === "off" || value === "important" || value === "all";
}
