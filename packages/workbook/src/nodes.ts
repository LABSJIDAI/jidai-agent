import type { parseDocument } from "htmlparser2";

type Node = ReturnType<typeof parseDocument>["children"][number];
type Tag = Extract<Node, { attribs: object }>;
type Words = Exclude<Extract<Node, { data: string }>, { name: string }>;

/** What a document consists of: things with a name and words. Asked by what a node says it is, since a node can come from any copy of the parser. */
export const isTag = (node: { type: string }): node is Tag => node.type === "tag" || node.type === "script" || node.type === "style";
export const isText = (node: { type: string }): node is Words => node.type === "text";
