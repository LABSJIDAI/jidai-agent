import { describe, expect, test } from "bun:test";

import { fetchesByItself, renderMarkdownHtml } from "../src/components/markdown/markdown-primitive";

describe("chat markdown images", () => {
  test("a picture from the web is a link that says where it leads, and is never fetched by itself", () => {
    for (const address of ["https://evil.example/p.png?q=what+you+know", "HTTPS://evil.example/p.png"]) {
      const html = renderMarkdownHtml(`![Greetings](<${address}>)`, "chat");
      expect(html).not.toContain("<img");
      expect(html).toContain(">Greetings (evil.example)</");
    }
    expect(renderMarkdownHtml("![x](//evil.example/p.png)", "chat")).not.toContain("<img");
  });

  // The cleaning itself needs a real browser. What it goes by can be asked here.
  test("HTML in an answer or a document loses every address that is fetched by itself", () => {
    for (const [tag, name, value] of [
      ["img", "src", "https://evil.example/p.png"], ["img", "srcset", "//evil.example/p.png 1x"], ["video", "poster", "https://evil.example/p.png"], ["source", "src", "https://evil.example/v.mp4"],
      ["image", "href", "https://evil.example/p.png"], ["use", "xlink:href", "https://evil.example/a.svg#x"], ["link", "href", "https://evil.example/a.css"], ["table", "background", "https://evil.example/p.png"],
      ["p", "style", "background:url(https://evil.example/p.png)"], ["p", "style", "background:u\\72l(//evil.example)"], ["p", "style", "background: image-set('https://evil.example/p.png' 1x)"], ["img", "src", "data:image/svg+xml,<svg/>"],
    ]) expect(fetchesByItself(tag!, name!, value!)).toBe(true);
    for (const value of ["url(https://evil.example/x.svg#m)", "URL( 'https://evil.example/x')", "u\\72l(https://evil.example/x)"]) {
      for (const name of ["mask", "filter", "fill", "clip-path"]) expect(fetchesByItself("rect", name, value)).toBe(true);
    }
    expect(fetchesByItself("rect", "fill", "url(#paint)")).toBe(false);
    for (const [tag, name, value] of [["a", "href", "https://good.example/"], ["p", "style", "color:red"], ["img", "src", "data:image/png;base64,AAAA"], ["p", "title", "https://good.example/"]]) {
      expect(fetchesByItself(tag!, name!, value!)).toBe(false);
    }
  });

  test("a picture from the folder is shown", () => {
    expect(renderMarkdownHtml("![chart](./chart.png)", "chat")).toContain('data-jidai-image-path="./chart.png"');
  });

  test("remote prose still shows images only as links", () => {
    const html = renderMarkdownHtml("![chart](https://example.com/chart.png)", "remote");
    expect(html).not.toContain("<img");
    expect(html).toContain('href="https://example.com/chart.png"');
  });
});
