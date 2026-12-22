import { describe, expect, it } from "vitest";

import { parseResearch } from "@/lib/notes/research";

const id = "344632b6-f911-47ca-a6ba-246d582de7c8";
const note = [
  "# Sample tool（does things）",
  "- 來源：https://example.com/tool",
  "- 類型：工具研究",
  "- 關鍵內容：",
  "  - 第一點，含 `code`。",
  "  - 第二點。",
  "- 安裝 / 取得方式：",
  "  - 官方：`npx -y sample`",
  `- 研究日期：2026-12-07；研究時狀態：想試；對應卡片：[library/feed/${id}.md](../feed/${id}.md)`,
  "- 適不適合 Shun：適合——理由。",
  "- 備註：無",
].join("\r\n");

describe("parseResearch", () => {
  it("reads the card, the verdict and each field as a section", () => {
    const research = parseResearch("sample-tool.md", note);
    expect(research).toMatchObject({ slug: "sample-tool", itemId: id, title: "Sample tool（does things）", verdict: "適合——理由。" });
    expect(research?.sections.map((section) => section.heading)).toEqual(["來源", "類型", "關鍵內容", "安裝 / 取得方式", "研究日期", "適不適合 Shun", "備註"]);
    expect(research?.sections[2].body).toBe("- 第一點，含 code。\n- 第二點。");
    expect(research?.sections[4].body).toBe(`2026-12-07；研究時狀態：想試；對應卡片：library/feed/${id}.md`);
  });

  it("reads what the note advises, and leaves the tool to the owner otherwise", () => {
    const advise = (line: string) => parseResearch("sample.md", `# Title\n- 建議狀態：${line}`)?.suggestion;
    expect(advise("不需要——只有 macOS 版")).toEqual({ isTool: true, reason: "只有 macOS 版" });
    expect(advise("不是工具——玩法文章")).toEqual({ isTool: false, reason: "玩法文章" });
    expect(advise("留給 Shun 決定")).toBeNull();
    expect(advise("不需要")).toBeNull();
    expect(parseResearch("sample-tool.md", note)?.suggestion).toBeNull();
  });

  it("keeps research without a card link, with its URLs for matching", () => {
    const research = parseResearch("sample.md", "# Title\n- 來源：X 貼文\n- 原文連結：https://x.com/a/status/1\n- Repo：`https://github.com/a/b`");
    expect(research).toMatchObject({ itemId: null, urls: ["https://x.com/a/status/1", "https://github.com/a/b"] });
  });

  it("skips a bad file name or a note without a title", () => {
    expect(parseResearch("Sample Tool.md", note)).toBeNull();
    expect(parseResearch("sample.md", "- 適不適合 Shun：適合")).toBeNull();
  });
});
