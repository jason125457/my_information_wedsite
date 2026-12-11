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

  it("skips research with no card link or a bad file name", () => {
    expect(parseResearch("sample.md", "# Title\n- 適不適合 Shun：適合")).toBeNull();
    expect(parseResearch("Sample Tool.md", note)).toBeNull();
  });
});
