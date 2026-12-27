import { z } from "zod"
import { COMPUTER_REFUSAL_CODES } from "@jidai/types/den/computers"

/** The computer the chat is typed on. Choosing it sends the chat's tools back here. */
export const THIS_COMPUTER_ID = "this-computer"
/** The sandbox Jidai runs on this computer. */
export const LOCAL_SANDBOX_ID = "local-sandbox"
export const LOCAL_SANDBOX_PROVIDER = "microsandbox"

export const PICKER_UNAVAILABLE_CODES = [...COMPUTER_REFUSAL_CODES, "offline", "connecting", "unsupported"] as const
export type PickerUnavailableCode = (typeof PICKER_UNAVAILABLE_CODES)[number]

export const sessionComputerSelectRequestSchema = z.strictObject({ computerId: z.string().min(1).max(256) })
export type SessionComputerSelectRequest = z.infer<typeof sessionComputerSelectRequestSchema>
