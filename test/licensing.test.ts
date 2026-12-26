import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const packageFiles = [
  "package.json",
  ...["packages", "apps"].flatMap((dir) =>
    readdirSync(new URL(`../${dir}/`, import.meta.url))
      .map((name) => `${dir}/${name}/package.json`)
      .filter((path) => existsSync(new URL(`../${path}`, import.meta.url))),
  ),
];

describe("license information", () => {
  it("is Apache-2.0 in LICENSE, NOTICE and every package", () => {
    expect(read("LICENSE")).toContain("Apache License\n                           Version 2.0, January 2004");
    expect(read("LICENSE")).toContain("END OF TERMS AND CONDITIONS");
    expect(read("NOTICE")).toContain("Apache License, Version 2.0");
    for (const path of packageFiles) expect(JSON.parse(read(path)).license, path).toBe("Apache-2.0");
  });

  it("is shown in every README and points to the notices and policies", () => {
    const readmes = readdirSync(new URL("../", import.meta.url)).filter((name) => /^README(\..+)?\.md$/.test(name));
    expect(readmes.length).toBeGreaterThan(1);
    for (const readme of readmes) {
      const text = read(readme);
      for (const link of ["./LICENSE", "./NOTICE", "./THIRD_PARTY_NOTICES.md", "./docs/licensing.md"]) {
        expect(text, `${readme} links ${link}`).toContain(`(${link})`);
      }
    }
    expect(read("THIRD_PARTY_NOTICES.md")).toMatch(/^# Third-party notices/);
  });
});
