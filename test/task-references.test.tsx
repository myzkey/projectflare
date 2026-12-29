/**
 * Task references in text (#12, PF-3): core's one rule for where they stand (findTaskReferences), the key list the
 * by-key route takes, and the remark plugin that makes them link nodes for MarkdownView (code, links and URLs left).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  findTaskReferences,
  maxTaskKeyLookup,
  parseTaskKeyList,
  referencedTaskKey,
  typedTaskReference,
} from "../packages/core/src/domain/task-reference";
import { ApplicationError } from "../packages/core/src/domain/errors";
import { MarkdownView } from "../packages/ui/src/markdown-view/markdown-view";
import { type MarkdownNode, markTextReferences } from "../packages/ui/src/markdown-view/text-references";

const texts = (text: string) => findTaskReferences(text).map((reference) => reference.text);

describe("findTaskReferences", () => {
  it("finds #123 and KEY-123 with where they start, their key and number", () => {
    expect(findTaskReferences("See #12 and PF-3.")).toEqual([
      { index: 4, text: "#12", projectKey: null, number: 12 },
      { index: 12, text: "PF-3", projectKey: "PF", number: 3 },
    ]);
    expect(texts("#1 at the start, WEB2-40 at the end PF-7")).toEqual(["#1", "WEB2-40", "PF-7"]);
  });

  it("takes punctuation and other scripts before and after, but not Latin letters, digits or _", () => {
    expect(texts("(#1) [#2] 「PF-3」、#4。タスク#5を見て, PF-6: done; 'WEB-7'!")).toEqual([
      "#1",
      "#2",
      "PF-3",
      "#4",
      "#5",
      "PF-6",
      "WEB-7",
    ]);
    expect(texts("abc#12 x_#3 9#4 #12abc #3_ #4é")).toEqual(["#4"]);
    expect(texts("xPF-1 PF-1x PF-1_")).toEqual([]);
  });

  it("leaves out entities, URLs' paths and fragments, file names, emails and repeated #", () => {
    expect(texts("&#123; x/#12 a.#3 me@PF-1 ##4 a-#5 docs/PF-6")).toEqual([]);
  });

  it("does not run on into a version, a range or a longer key", () => {
    expect(texts("#1.5 PF-1-2 PF-1.2 v#2.0")).toEqual([]);
    // A full stop or hyphen that ends the phrase is fine.
    expect(texts("Fixed in #12. Then PF-3 - done.")).toEqual(["#12", "PF-3"]);
  });

  it("takes numbers from 1 with at most 9 digits, and keys as projects have them (uppercase, 2–6)", () => {
    expect(texts("#0 #01 #1234567890 #123456789")).toEqual(["#123456789"]);
    expect(texts("P-1 pf-1 Pf-1 1PF-1 ABCDEFG-1 ABCDEF-1")).toEqual(["ABCDEF-1"]);
  });

  it("handles surrogate pairs and combining marks around references", () => {
    const text = "🎉#1 é#2 👍🏽PF-3";
    expect(findTaskReferences(text).map(({ index, text: found }) => [index, found])).toEqual([
      [2, "#1"],
      [text.indexOf("#2"), "#2"],
      [text.indexOf("PF-3"), "PF-3"],
    ]);
  });

  it("names a #123 in the text's project, and a key as it is", () => {
    const [hash, key] = findTaskReferences("#12 WEB-3");
    expect(referencedTaskKey(hash!, "PF")).toBe("PF-12");
    expect(referencedTaskKey(hash!, null)).toBeNull();
    expect(referencedTaskKey(key!, "PF")).toBe("WEB-3");
  });
});

describe("typedTaskReference", () => {
  it("reads the reference being written before the caret: # or a key, and what follows it", () => {
    expect(typedTaskReference("See #")).toEqual({ index: 4, text: "#", projectKey: null, query: "" });
    expect(typedTaskReference("See #12")).toEqual({ index: 4, text: "#12", projectKey: null, query: "12" });
    expect(typedTaskReference("#ログイン")).toEqual({
      index: 0,
      text: "#ログイン",
      projectKey: null,
      query: "ログイン",
    });
    expect(typedTaskReference("(WEB-")).toEqual({ index: 1, text: "WEB-", projectKey: "WEB", query: "" });
    expect(typedTaskReference("タスクPF-3")).toEqual({ index: 3, text: "PF-3", projectKey: "PF", query: "3" });
  });

  it("stands where findTaskReferences takes a reference, and ends at white space", () => {
    for (const text of ["abc#", "x/#1", "&#", "##", "a@b#", "file.#", "xWEB-", "web-", "A-", "#12 ", "#a b"]) {
      expect(typedTaskReference(text), text).toBeNull();
    }
    // Whatever it suggests is then a reference where it was written.
    for (const before of ["", "See ", "(", "タスク", "「"]) {
      expect(typedTaskReference(`${before}#`)).not.toBeNull();
      expect(findTaskReferences(`${before}#12 `).map((reference) => reference.index)).toEqual([before.length]);
    }
  });

  it("takes at most 50 characters after # or the key", () => {
    expect(typedTaskReference(`#${"a".repeat(50)}`)?.query).toHaveLength(50);
    expect(typedTaskReference(`#${"a".repeat(51)}`)).toBeNull();
  });
});

describe("parseTaskKeyList", () => {
  const refused = (value: unknown) => {
    try {
      parseTaskKeyList(value);
      return null;
    } catch (error) {
      return error instanceof ApplicationError ? [error.status, error.code, error.details] : error;
    }
  };

  it("reads keys, case ignored, each once; none when empty or left out", () => {
    expect(parseTaskKeyList("pf-1, WEB-2,PF-1,,")).toEqual([
      { key: "PF", number: 1 },
      { key: "WEB", number: 2 },
    ]);
    expect(parseTaskKeyList("")).toEqual([]);
    expect(parseTaskKeyList(null)).toEqual([]);
    expect(parseTaskKeyList(undefined)).toEqual([]);
  });

  it(`takes at most ${maxTaskKeyLookup} and refuses what is not a key`, () => {
    const keys = Array.from({ length: maxTaskKeyLookup }, (_, index) => `PF-${index + 1}`);
    expect(parseTaskKeyList(keys.join(","))).toHaveLength(maxTaskKeyLookup);
    for (const value of [[...keys, "PF-51"].join(","), "PF-1,nope", "#1", "PF-0", 42, ["PF-1"]]) {
      expect(refused(value)).toEqual([400, "invalid_task_keys", { field: "keys" }]);
    }
  });
});

describe("the remark plugin", () => {
  const find = (text: string) => findTaskReferences(text);

  it("makes each reference in text a link node marked with its text, and reports them in order", () => {
    const tree: MarkdownNode = {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: "See #1 and PF-2." }] },
        { type: "paragraph", children: [{ type: "inlineCode", value: "#3" }] },
        {
          type: "paragraph",
          children: [{ type: "link", url: "https://x/#4", children: [{ type: "text", value: "#4" }] }],
        },
        { type: "heading", children: [{ type: "emphasis", children: [{ type: "text", value: "#5" }] }] },
      ],
    };
    expect(markTextReferences(tree, find)).toEqual(["#1", "PF-2", "#5"]);
    const reference = (text: string) => ({
      type: "link",
      url: "",
      title: null,
      children: [{ type: "text", value: text }],
      data: { hProperties: { dataReference: text } },
    });
    expect(tree.children?.[0]?.children).toEqual([
      { type: "text", value: "See " },
      reference("#1"),
      { type: "text", value: " and " },
      reference("PF-2"),
      { type: "text", value: "." },
    ]);
    // Code and links are as they were; a heading's text is text.
    expect(tree.children?.[1]?.children).toEqual([{ type: "inlineCode", value: "#3" }]);
    expect(tree.children?.[2]?.children?.[0]?.children).toEqual([{ type: "text", value: "#4" }]);
    expect(tree.children?.[3]?.children?.[0]?.children).toEqual([reference("#5")]);
  });

  it("is used by MarkdownView only with references, which renders each as the app says", () => {
    const markdown = [
      "Ship #1, PF-2 and #404.",
      "",
      "`#3` [#4](https://example.com/#4) https://example.com/#5 <https://example.com/PF-6>",
      "",
      "```",
      "#7",
      "```",
      "",
      "| A |",
      "| - |",
      "| PF-8 |",
    ].join("\n");
    const html = renderToStaticMarkup(
      <MarkdownView
        markdown={markdown}
        references={{
          find,
          render: (text) => (text === "#404" ? null : <a href={`/tasks/${text}`}>{`[${text}]`}</a>),
        }}
      />,
    );
    expect(html).toContain('Ship <a href="/tasks/#1">[#1]</a>, <a href="/tasks/PF-2">[PF-2]</a> and #404.');
    expect(html).toContain("<code>#3</code>");
    expect(html).toContain('<a href="https://example.com/#4">#4</a>');
    expect(html).toContain('<a href="https://example.com/#5">https://example.com/#5</a>');
    expect(html).toContain('<a href="https://example.com/PF-6">https://example.com/PF-6</a>');
    expect(html).toContain("<code>#7\n</code>");
    expect(html).toContain('<td><a href="/tasks/PF-8">[PF-8]</a></td>');
    // Without references, the text stays text.
    expect(renderToStaticMarkup(<MarkdownView markdown="Ship #1." />)).toContain("<p>Ship #1.</p>");
  });

  it("keeps a heading's id from its text as written", () => {
    const html = renderToStaticMarkup(
      <MarkdownView
        markdown="## Follow-up to #12"
        onHeadings={() => {}}
        references={{ find, render: (text) => <a href="/t">{`KEY${text}`}</a> }}
      />,
    );
    expect(html).toContain('<h2 id="follow-up-to-12">Follow-up to <a href="/t">KEY#12</a></h2>');
  });
});
