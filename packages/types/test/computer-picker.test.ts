import assert from "node:assert/strict"
import { test } from "node:test"
import { sessionComputerSelectRequestSchema } from "@jidai/types/computer-picker"

test("computer selection requires a nonempty id and rejects extra fields", () => {
  const request = { computerId: "studio-mac" }
  assert.deepEqual(sessionComputerSelectRequestSchema.parse(request), request)
  assert.equal(sessionComputerSelectRequestSchema.safeParse({ ...request, extra: true }).success, false)
  assert.equal(sessionComputerSelectRequestSchema.safeParse({ computerId: "" }).success, false)
})
