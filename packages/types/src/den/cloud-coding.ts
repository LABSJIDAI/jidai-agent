export const CLOUD_CODING_WORKER_ID_HEADER = "x-jidai-cloud-worker-id"
export const CLOUD_CODING_WORKER_PROOF_HEADER = "x-jidai-cloud-worker-proof"
export const CLOUD_CODING_WORKER_PROOF_VERSION = "v1"

export function cloudCodingWorkerProofMessage(workerId: string, bearerSha256Hex: string): string {
  return `jidai-cloud-worker-proof:${CLOUD_CODING_WORKER_PROOF_VERSION}:${workerId}:${bearerSha256Hex}`
}
