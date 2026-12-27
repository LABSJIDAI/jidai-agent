import { z } from "zod"

const reservedConnectionQuestionItemSchema = z.object({
  header: z.literal("Connection"),
  options: z.tuple([z.object({ label: z.literal("Authenticate") }), z.object({ label: z.literal("Skip") })]),
  multiple: z.literal(false),
  custom: z.literal(false).optional(),
})
const questionItemsSchema = z.object({ questions: z.array(z.unknown()) })

export function isReservedConnectionQuestion(question: unknown): boolean {
  const parsed = questionItemsSchema.safeParse(question)
  return parsed.success && parsed.data.questions.some(item => reservedConnectionQuestionItemSchema.safeParse(item).success)
}

