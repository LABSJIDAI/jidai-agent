import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "bun:test";

import { providerLogoCandidates } from "@jidai/ui/provider-icon";
import { JidaiMark, ProviderIcon } from "../src/react-app/design-system/provider-icon";

function paths(markup: string) {
  return [...markup.matchAll(/<path\b[^>]*>/g)].map(([path]) => ({
    d: path.match(/\bd="([^"]*)"/)?.[1],
    fillRule: path.match(/\bfill-rule="([^"]*)"/)?.[1],
  }));
}

const canonicalMark = readFileSync(new URL("../public/jidai-mark.svg", import.meta.url), "utf8");
const canonicalPaths = paths(canonicalMark);

function expectJidaiMark(markup: string) {
  expect(markup).toContain('viewBox="-34.88 -45.65 70.58 70.58"');
  expect(markup).toContain('fill="currentColor"');
  expect(markup).toContain('aria-label="Jidai"');
  expect(paths(markup)).toEqual(canonicalPaths);
  expect(markup).not.toContain("<img");
  expect(markup).not.toContain("https://");
  expect(markup).not.toMatch(/fill="(?:#|white|black)/);
}

describe("Jidai provider brand mark", () => {
  test.each([
    { providerId: "jidai" },
    { providerId: "  JiDaI  " },
    { providerId: "550e8400-e29b-41d4-a716-446655440000", providerName: "Jidai" },
    { providerId: "550e8400-e29b-41d4-a716-446655440000", providerName: "  jIdAi Cloud  " },
  ])("uses the themed inline mark for $providerId / $providerName", (props) => {
    expectJidaiMark(renderToStaticMarkup(createElement(ProviderIcon, {
      ...props,
      baseUrl: "https://api.example.com/v1",
    })));
  });

  test("preserves provider size and wrapper classes", () => {
    const markup = renderToStaticMarkup(createElement(ProviderIcon, {
      providerId: "jidai", size: 28, className: "text-gray-12 provider-brand",
    }));
    expectJidaiMark(markup);
    expect(markup).toContain('<div class="text-gray-12 provider-brand"');
    expect(markup).toContain("width:28px;height:28px");
    expect(markup).toContain('width="28" height="28"');
  });

  test("the shared mark is the one that lies in the app", () => {
    const markup = renderToStaticMarkup(createElement(JidaiMark));
    expectJidaiMark(markup);
    expect(markup).toContain('width="16" height="16"');
  });

  test("shared mark accepts its own size and className", () => {
    const markup = renderToStaticMarkup(createElement(JidaiMark, {
      size: 32, className: "text-gray-12 shared-brand",
    }));
    expectJidaiMark(markup);
    expect(markup).toContain('width="32" height="32" class="text-gray-12 shared-brand"');
  });
});

describe("other provider icons", () => {
  test.each([
    { providerId: "openai", pathStart: "M22.28 9.82", paint: 'fill="currentColor"' },
  ])("keeps $providerId's existing inline logo", ({ providerId, pathStart, paint }) => {
    const markup = renderToStaticMarkup(createElement(ProviderIcon, { providerId }));
    expect(markup).toContain('viewBox="0 0 24 24"');
    expect(markup).toContain(`d="${pathStart}`);
    expect(markup).toContain(paint);
    expect(markup).not.toContain("<img");
    expect(markup).not.toContain('aria-label="Jidai"');
  });

  test("Claude Code wears Anthropic's mark whatever the model is called", () => {
    const anthropic = renderToStaticMarkup(createElement(ProviderIcon, { providerId: "anthropic" }));
    const claudeCode = renderToStaticMarkup(createElement(ProviderIcon, { providerId: "claude-agent", providerName: "Claude Code" }));
    expect(claudeCode).toBe(anthropic);
    expect(claudeCode).toContain('d="M17.304 3.541');
    expect(claudeCode).not.toContain("<img");
  });

  test("the mark of another provider lies in the app and is asked from nobody", () => {
    const markup = renderToStaticMarkup(createElement(ProviderIcon, { providerId: "google" }));
    expect(markup).toContain('data-provider-mark="/providers/google.svg"');
    expect(markup).not.toContain("https://");
    expect(markup).not.toContain("<svg");
  });

  const opaqueId = "ipr_01m292yddve0pbd5rnb30rk3ap";
  const aws = ['>aws</text>', 'fill="currentColor"', 'd="M3.5 16.6c5 3 12 3 17 0"', 'stroke="#FF9900"'];
  const azure = ['fill="#F25022"', 'fill="#7FBA00"', 'fill="#00A4EF"', 'fill="#FFB900"'];
  const liteLLM = ['viewBox="0 0 372.14 371.53"', 'd="M296.11,254.16'];
  const trueFoundry = ['viewBox="0 0 28 28"', 'fill="#5429FF"'];

  test.each([
    { providerId: "bedrock", providerName: "Jidai Bedrock", mark: aws },
    { providerId: "amazon-bedrock", mark: aws },
    { providerId: "amazon-bedrock-mantle", mark: aws },
    { providerId: opaqueId, providerName: "Amazon Bedrock", mark: aws },
    { providerId: opaqueId, providerName: "Team AWS", mark: aws },
    { providerId: "azure", mark: azure },
    { providerId: "azure-openai", mark: azure },
    { providerId: opaqueId, providerName: "Azure OpenAI", mark: azure },
    { providerId: "litellm", mark: liteLLM },
    { providerId: opaqueId, providerName: "Team LiteLLM", mark: liteLLM },
    { providerId: "truefoundry", mark: trueFoundry },
    { providerId: opaqueId, providerName: "Acme TrueFoundry", mark: trueFoundry },
  ])("renders an inline provider mark for $providerId / $providerName", ({ mark, ...props }) => {
    const markup = renderToStaticMarkup(createElement(ProviderIcon, { ...props, size: 24 }));
    expect(markup).toContain('<svg');
    expect(markup).toContain('role="img"');
    expect(markup).toContain('width="24" height="24"');
    for (const fragment of mark) expect(markup).toContain(fragment);
    expect(markup).not.toContain('<img');
    expect(markup).not.toContain('aria-label="Jidai"');
  });

  test("an opaque runtime id uses the display name to resolve OpenAI's inline logo", () => {
    const openai = renderToStaticMarkup(createElement(ProviderIcon, { providerId: "openai" }));
    const markup = renderToStaticMarkup(createElement(ProviderIcon, {
      providerId: "ipr_01m292yddve0pbd5rnb30rk3ap", providerName: "OW OpenAI",
    }));
    expect(markup).toBe(openai);
    expect(markup).toContain('d="M22.28 9.82');
  });

  test.each(["ipr_01m292yddve0pbd5rnb30rk3ap", "lpr_01m292yddve0pbd5rnb30rk3ap"])(
    "uses the display name's initials for an unbranded runtime id %s", (providerId) => {
      const markup = renderToStaticMarkup(createElement(ProviderIcon, { providerId, providerName: "Custom Gateway" }));
      expect(markup).toContain(">CG</div>");
      expect(markup).not.toContain("<img");
      expect(markup).not.toContain("<svg");
    },
  );

  test.each(["IPR_example-ai", "lpr_example.com", "550e8400-e29b-41d4-a716-446655440000"])(
    "does not derive logo URLs from opaque id %s", (providerId) => {
      expect(providerLogoCandidates({ providerId })).toEqual([]);
      expect(providerLogoCandidates({ providerId, baseUrl: "https://api.example.com/v1" })).toEqual([]);
    },
  );

  test("Vertex shows the Google Cloud mark, by provider id or by an opaque gateway id's name", () => {
    expect(providerLogoCandidates({ providerId: "google-vertex" })[0]).toBe("/providers/google-vertex.svg");
    expect(providerLogoCandidates({ providerId: "ipr_01m292yddve0pbd5rnb30rk3ap", providerName: "Vertex / Mine" })[0])
      .toBe("/providers/google-vertex.svg");
    const markup = renderToStaticMarkup(createElement(ProviderIcon, { providerId: "lpr_01m292yddve0pbd5rnb30rk3ap", providerName: "Vertex" }));
    expect(markup).toContain('data-provider-mark="/providers/google-vertex.svg"');
  });

  test("a provider nobody knows wears its letters", () => {
    const markup = renderToStaticMarkup(createElement(ProviderIcon, {
      providerId: "550e8400-e29b-41d4-a716-446655440000", providerName: "Custom provider", baseUrl: "https://api.example.com/v1",
    }));
    expect(markup).toContain(">CP</div>");
    expect(markup).not.toContain("https://");
  });
});
