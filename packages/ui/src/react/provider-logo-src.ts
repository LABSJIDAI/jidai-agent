/** The marks that lie in the app, by the provider's id in models.dev. Nothing is asked from anybody to draw one. */
const MARKS = new Set([
  "302ai",
  "abacus",
  "aihubmix",
  "alibaba",
  "alibaba-cn",
  "alibaba-coding-plan",
  "alibaba-coding-plan-cn",
  "amazon-bedrock",
  "anthropic",
  "azure",
  "azure-cognitive-services",
  "bailing",
  "baseten",
  "berget",
  "cerebras",
  "chutes",
  "clarifai",
  "claude-agent",
  "cloudferro-sherlock",
  "cloudflare-ai-gateway",
  "cloudflare-workers-ai",
  "cohere",
  "cortecs",
  "deepinfra",
  "deepseek",
  "digitalocean",
  "dinference",
  "drun",
  "evroc",
  "fastrouter",
  "fireworks-ai",
  "firmware",
  "friendli",
  "github-copilot",
  "github-models",
  "gitlab",
  "google",
  "google-ai-plan",
  "google-vertex",
  "google-vertex-anthropic",
  "groq",
  "helicone",
  "huggingface",
  "iflowcn",
  "inception",
  "inference",
  "io-net",
  "jiekou",
  "kilo",
  "kimi-for-coding",
  "kuae-cloud-coding-plan",
  "llama",
  "lmstudio",
  "lucidquery",
  "meganova",
  "meituan",
  "meta",
  "minimax",
  "minimax-cn",
  "minimax-cn-coding-plan",
  "minimax-coding-plan",
  "mistral",
  "moark",
  "modelscope",
  "moonshotai",
  "moonshotai-cn",
  "morph",
  "nano-gpt",
  "nebius",
  "nova",
  "novita-ai",
  "nvidia",
  "ollama-cloud",
  "openai",
  "openrouter",
  "ovhcloud",
  "perplexity",
  "perplexity-agent",
  "poe",
  "privatemode-ai",
  "qihang-ai",
  "qiniu-ai",
  "reflection",
  "requesty",
  "sap-ai-core",
  "scaleway",
  "siliconflow",
  "siliconflow-cn",
  "stackit",
  "stepfun",
  "submodel",
  "synthetic",
  "tencent",
  "tencent-coding-plan",
  "thinkingmachines",
  "togetherai",
  "upstage",
  "v0",
  "venice",
  "vercel",
  "vivgrid",
  "vultr",
  "wandb",
  "xai",
  "xiaomi",
  "zai",
  "zai-coding-plan",
  "zenmux",
  "zhipuai",
  "zhipuai-coding-plan",
]);

const SAME_MARK: Record<string, string> = {
  gemini: "google",
  vertex: "google-vertex",
  bedrock: "amazon-bedrock",
  "azure-openai": "azure",
  together: "togetherai",
  fireworks: "fireworks-ai",
  ollama: "ollama-cloud",
  mistralai: "mistral",
};

export function isOpaqueProviderId(normalizedId: string) {
  return !normalizedId || /^(lpr|ipr)_/i.test(normalizedId) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(normalizedId);
}

const NAMED_PROVIDER_FAMILIES = ["vertex", "gemini", "google"] as const;

export function providerFamilyFromName(name?: string | null) {
  const words: string[] = name?.trim().toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return NAMED_PROVIDER_FAMILIES.find((family) => words.includes(family));
}

/** Where the mark of a provider lies in the app, or nothing: then its letters stand in for it. */
export function providerLogoCandidates(input: {
  providerId?: string | null;
  providerName?: string | null;
  baseUrl?: string | null;
}): string[] {
  const rawId = input.providerId?.trim().toLowerCase() ?? "";
  const id = isOpaqueProviderId(rawId) ? providerFamilyFromName(input.providerName) ?? rawId : rawId;
  const mark = SAME_MARK[id] ?? id;
  return MARKS.has(mark) ? [`/providers/${mark}.svg`] : [];
}
