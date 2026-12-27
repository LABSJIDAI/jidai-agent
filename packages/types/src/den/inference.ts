export const GATEWAY_QUOTA_ADAPTER = "jidai_gateway_quota";
export const PROVIDER_BUDGET_ERROR_CODE = "provider_budget_exceeded";
export const PROVIDER_BUDGET_ERROR_MESSAGE = "Your organization's model provider spending budget has been reached. Check your usage or switch to another model.";
export const GATEWAY_EARLY_BUDGET_HEADER = "x-jidai-early-budget";
export const GATEWAY_EARLY_UPSTREAM_READY = ": jidai upstream ready";

function transportField(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? Reflect.get(value, key) : undefined;
}

const URL_FIELDS = ["url", "requestUrl", "responseUrl"];
const ORIGIN_FIELDS = ["origin", "requestOrigin", "responseOrigin"];

function collectFields(records: readonly unknown[], keys: readonly string[], mappedPrefix: string): string[] {
  return [...new Set(records.flatMap((record) => {
    if (!record || typeof record !== "object") return [];
    const mappedKeys = Object.keys(record).filter((key) => key.startsWith(mappedPrefix));
    return [...keys, ...mappedKeys].map((key) => transportField(record, key)).filter((value): value is string => typeof value === "string");
  }))];
}

export function inferenceErrorTransport(error: unknown) {
  const cause = transportField(error, "cause");
  const records = [error, transportField(error, "data"), cause, transportField(cause, "data")].flatMap((record) =>
    [record, transportField(record, "metadata"), transportField(record, "request"), transportField(record, "response")]);
  return {
    urls: collectFields(records, URL_FIELDS, "jidaiTransportUrl"),
    origins: collectFields(records, ORIGIN_FIELDS, "jidaiTransportOrigin"),
  };
}

export function inferenceErrorTransportMetadata(error: unknown): Record<string, string> {
  const { urls, origins } = inferenceErrorTransport(error);
  return {
    ...Object.fromEntries(urls.map((url, index) => [`jidaiTransportUrl${index}`, url])),
    ...Object.fromEntries(origins.map((origin, index) => [`jidaiTransportOrigin${index}`, origin])),
  };
}

/**
 * The organization used its Jidai Models allowance for one window. It lasts until that window resets, so it is
 * not a rate limit and clients must not retry it: the gateway answers 429 with these markers, `retry-after` and
 * `x-should-retry: false`. The body never names the organization and holds no digits, because engines retry any
 * error whose text mentions a 5xx/429 status or a rate limit.
 */
export const JIDAI_MODELS_ALLOWANCE_ERROR_CODE = "jidai_models_allowance_reached";
export const JIDAI_MODELS_ALLOWANCE_SOURCE = "jidai_models";
export const JIDAI_MODELS_ALLOWANCE_MESSAGE = "Your workspace used its Jidai Models allowance.";

export function jidaiModelsAllowanceErrorBody() {
  return {
    error: {
      message: JIDAI_MODELS_ALLOWANCE_MESSAGE,
      type: "usage_limit_error",
      param: null,
      code: JIDAI_MODELS_ALLOWANCE_ERROR_CODE,
      source: JIDAI_MODELS_ALLOWANCE_SOURCE,
    },
  } as const;
}

export function hasJidaiModelsAllowanceHttpMarker(response: Pick<Response, "status" | "headers">): boolean {
  return response.status === 429
    && response.headers.get("X-Jidai-Error-Code") === JIDAI_MODELS_ALLOWANCE_ERROR_CODE
    && response.headers.get("X-Jidai-Usage-State") === "blocked";
}
