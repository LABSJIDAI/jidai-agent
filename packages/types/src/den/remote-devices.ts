/** Who runs the computer. `workbot` is Workbot's own cloud computer, whatever provider the runner uses. */
export const REMOTE_DEVICE_PROVIDERS = ["jidai_desktop", "workbot", "freestyle", "daytona", "mac_host", "other"] as const

export const REMOTE_DEVICE_PLATFORMS = ["darwin", "win32", "linux"] as const

/** Last reported availability: stale virtual-computer reports are unknown, not assumed pauses. */
export const REMOTE_DEVICE_AVAILABILITIES = ["online", "paused", "needs_setup", "offline", "unknown"] as const
