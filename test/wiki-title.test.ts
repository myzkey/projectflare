import { describe, expect, it } from "vitest";
import { stripLeadingTitle } from "@/entities/wiki-page";

describe("stripLeadingTitle", () => {
  it("drops an opening H1 that repeats the title", () => {
    expect(stripLeadingTitle("# Architecture\n\nWorkers and D1.", "Architecture")).toBe("Workers and D1.");
    expect(stripLeadingTitle("\n\n#   Architecture  #\r\nBody", "architecture")).toBe("Body");
    expect(stripLeadingTitle("Architecture\n===\n\nBody", "Architecture")).toBe("Body");
    expect(stripLeadingTitle("# Architecture", "Architecture")).toBe("");
  });

  it("keeps everything else as it is", () => {
    const markdown = "# Overview\n\nBody";
    expect(stripLeadingTitle(markdown, "Architecture")).toBe(markdown);
    expect(stripLeadingTitle("## Architecture\nBody", "Architecture")).toBe("## Architecture\nBody");
    expect(stripLeadingTitle("Intro\n\n# Architecture", "Architecture")).toBe("Intro\n\n# Architecture");
    expect(stripLeadingTitle("#Architecture", "Architecture")).toBe("#Architecture");
    expect(stripLeadingTitle("# \n\nBody", "")).toBe("# \n\nBody");
    expect(stripLeadingTitle("", "Architecture")).toBe("");
  });

  it("reads headings as the earlier pattern did", () => {
    // The pattern this replaced (quadratic on long lines, so only used here on short ones).
    const earlier = (markdown: string, title: string) => {
      const line = markdown.split(/\r?\n/)[0] ?? "";
      const atx = /^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
      const norm = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
      return atx && norm(title) && norm(atx[1]) === norm(title) ? "" : markdown;
    };
    const alphabet = [" ", "\t", "#", "a", "b", "\r"];
    let seed = 7;
    const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    for (let round = 0; round < 20_000; round += 1) {
      let line = "";
      const length = Math.floor(random() * 10);
      for (let index = 0; index < length; index += 1) line += alphabet[Math.floor(random() * alphabet.length)];
      for (const title of ["a", "a b", "#", "##", "a #", "a#"]) {
        if (!line.trim()) continue;
        expect(stripLeadingTitle(line, title), JSON.stringify({ line, title })).toBe(earlier(line, title));
      }
    }
  });

  it("stays fast on a long line that made the earlier pattern backtrack", () => {
    const started = performance.now();
    for (const body of [
      `# a${" ".repeat(999_990)}b`,
      `# a${" ".repeat(999_990)}#b`,
      `# ${" ".repeat(999_990)}\ra`,
      `# a${"\t ".repeat(499_995)}##x`,
    ]) {
      expect(stripLeadingTitle(body, "a")).toBe(body);
    }
    expect(stripLeadingTitle(`# a${" ".repeat(999_990)}##${" ".repeat(10)}\nBody`, "a")).toBe("Body");
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
