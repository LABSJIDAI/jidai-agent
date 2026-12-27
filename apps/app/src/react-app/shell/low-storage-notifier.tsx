import { useEffect, useRef } from "react"
import { useQuery } from "@tanstack/react-query"

import { createJidaiServerClient, isLoopbackJidaiServerUrl, jidaiDiskFullEvent, type JidaiDiskSpace } from "@/app/lib/jidai-server"
import { toast } from "@/components/ui/sonner"
import { lowStorageCleanedUp, lowStorageNotice, parseLowStorageAnnouncement, type LowStorageAnnouncement } from "./low-storage"
import { resolveJidaiConnection } from "./jidai-connection"

const LOW_STORAGE_POLL_MS = 5 * 60 * 1000
const LOW_STORAGE_TOAST_ID = "low-storage"
const ANNOUNCED_KEY = "jidai.lowStorageAnnounced.v1"

function readAnnounced(): LowStorageAnnouncement | null {
  try {
    return parseLowStorageAnnouncement(window.localStorage.getItem(ANNOUNCED_KEY))
  } catch {
    return null
  }
}

function writeAnnounced(announcement: LowStorageAnnouncement | null) {
  try {
    if (announcement) window.localStorage.setItem(ANNOUNCED_KEY, JSON.stringify(announcement))
    else window.localStorage.removeItem(ANNOUNCED_KEY)
  } catch {
  }
}

async function readLocalDiskSpace(): Promise<JidaiDiskSpace | null> {
  const connection = await resolveJidaiConnection()
  const onThisComputer = connection.source === "desktop-runtime" || isLoopbackJidaiServerUrl(connection.normalizedBaseUrl)
  if (!onThisComputer) return null
  return createJidaiServerClient({
    baseUrl: connection.normalizedBaseUrl,
    token: connection.resolvedToken || undefined,
    hostToken: connection.resolvedHostToken || undefined,
  }).diskSpace()
}

export function LowStorageNotifier() {
  const saveFailed = useRef(false)
  const shown = useRef(false)
  const { data: status, dataUpdatedAt, refetch } = useQuery({
    queryKey: ["jidai", "disk-space"],
    queryFn: readLocalDiskSpace,
    refetchInterval: LOW_STORAGE_POLL_MS,
    refetchIntervalInBackground: true,
    retry: false,
  })

  useEffect(() => {
    const recheck = () => {
      saveFailed.current = true
      void refetch()
    }
    window.addEventListener(jidaiDiskFullEvent, recheck)
    return () => window.removeEventListener(jidaiDiskFullEvent, recheck)
  }, [refetch])

  useEffect(() => {
    const dismiss = () => {
      if (shown.current) toast.dismiss(LOW_STORAGE_TOAST_ID)
      shown.current = false
    }
    if (!status) return
    if (status.level === "ok") {
      dismiss()
      if (lowStorageCleanedUp(status)) writeAnnounced(null)
      saveFailed.current = false
      return
    }
    const now = Date.now()
    const notice = lowStorageNotice({ status, announced: readAnnounced(), now, saveFailed: saveFailed.current })
    saveFailed.current = false
    if (!notice) return
    writeAnnounced({ level: notice.level, at: now })
    shown.current = true
    const show = notice.level === "critical" ? toast.error : toast.warning
    show(notice.title, { id: LOW_STORAGE_TOAST_ID, description: notice.description, duration: Infinity })
  }, [status, dataUpdatedAt])

  return null
}
