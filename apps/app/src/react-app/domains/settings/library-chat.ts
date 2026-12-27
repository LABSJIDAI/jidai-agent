
import type { SkillCard } from "@/app/types";
import { encodeConnectorToken } from "@/react-app/kernel/capability-draft";

type ChatSkill = Pick<SkillCard, "name" | "trigger">;
export type LibraryChat = { skills?: ChatSkill[]; connectors?: string[] };

export function libraryChatDraft({ skills = [], connectors = [] }: LibraryChat) {
  const tokens = [
    ...skills.map(skill => `[skill ${skill.name}]`),
    ...connectors.map(encodeConnectorToken),
  ];
  return tokens.length ? `${tokens.join(" ")} ` : "";
}
