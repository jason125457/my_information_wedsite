import { describe, expect, it } from "vitest";

import { parseNote } from "@/lib/notes/parse";

const note = `# 節目〈標題〉

記憶不是照相機。

## 節目資訊

- 節目：示範

## 重點

1. 第一點
2. 第二點

## 這週要試
睡前想三件好事。

## 回顧
（空著。Muse 每週問 Shun 一次）

## Shun 的一句話心得

> 「記憶本來就不可靠。」

---

本篇依完整逐字稿整理。
`;

describe("parseNote", () => {
  it("reads the title, gist, date, kind and sections, and drops the footer", () => {
    const parsed = parseNote("podcasts/2026-12-09-sample-episode.md", note);
    expect(parsed).toMatchObject({
      slug: "podcasts/2026-12-09-sample-episode",
      kind: "podcast",
      title: "節目〈標題〉",
      oneLiner: "記憶不是照相機。",
      noteDate: "2026-12-09",
      hasReview: false,
    });
    expect(parsed?.sections.map((section) => section.heading)).toEqual(["節目資訊", "重點", "這週要試", "回顧", "Shun 的一句話心得"]);
    expect(parsed?.sections[1].body).toBe("1. 第一點\n2. 第二點");
    expect(parsed?.sections.at(-1)?.body).toBe("> 「記憶本來就不可靠。」");
  });

  it("counts a review only when Muse wrote a dated entry", () => {
    const reviewed = note.replace("（空著。Muse 每週問 Shun 一次）", "- 2026-12-16：試了，有用");
    expect(parseNote("books/2026-12-09-a-book.md", reviewed)).toMatchObject({ kind: "book", hasReview: true });
  });

  it("handles Windows line endings", () => {
    expect(parseNote("podcasts/2026-12-09-x.md", note.replace(/\n/g, "\r\n"))?.title).toBe("節目〈標題〉");
  });

  it("skips files that are not notes", () => {
    expect(parseNote("podcasts/2026-12-09-x.transcript.md", note)).toBeNull();
    expect(parseNote("podcasts/notes.md", note)).toBeNull();
    expect(parseNote("research/2026-12-09-x.md", note)).toBeNull();
    expect(parseNote("podcasts/2026-12-09-x.md", "no title here")).toBeNull();
  });
});
