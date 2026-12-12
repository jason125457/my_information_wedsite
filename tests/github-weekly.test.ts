import { describe, expect, it } from "vitest";

import { mergeCandidates, parseSearchResponse, pickNote, resolvePicks, searchQueries, type RepoCandidate } from "@/lib/library/github-weekly";

const repo = (fullName: string, stars: number): RepoCandidate => ({
  fullName,
  url: `https://github.com/${fullName}`,
  description: "",
  stars,
  topics: [],
});

describe("GitHub weekly tools", () => {
  it("searches each topic for repos created in the last 30 days", () => {
    const queries = searchQueries(new Date("2026-12-12T12:00:00Z"));
    expect(queries).toContain("topic:claude-code created:>2026-11-12 stars:>=50");
    expect(queries).toHaveLength(5);
  });

  it("drops forks, archived repos and non-GitHub links", () => {
    const parsed = parseSearchResponse({
      items: [
        { full_name: "a/ok", html_url: "https://github.com/a/ok", description: null, stargazers_count: 90 },
        { full_name: "a/fork", html_url: "https://github.com/a/fork", description: "x", stargazers_count: 99, fork: true },
        { full_name: "a/old", html_url: "https://github.com/a/old", description: "x", stargazers_count: 99, archived: true },
        { full_name: "a/odd", html_url: "https://example.com/a/odd", description: "x", stargazers_count: 99 },
      ],
    });
    expect(parsed.map((r) => r.fullName)).toEqual(["a/ok"]);
    expect(parsed[0].description).toBe("");
  });

  it("merges topics once each, skips known repos, most-starred first", () => {
    const merged = mergeCandidates(
      [
        [repo("a/one", 10), repo("a/two", 300)],
        [repo("A/One", 10), repo("a/known", 999)],
      ],
      (url) => url.endsWith("/known"),
    );
    expect(merged.map((r) => r.fullName)).toEqual(["a/two", "a/one"]);
  });

  it("keeps only real, distinct picks, at most five", () => {
    const candidates = ["a/1", "a/2", "a/3", "a/4", "a/5", "a/6"].map((name) => repo(name, 1));
    const picks = resolvePicks(
      {
        picks: [
          { full_name: "a/1", reason: "r" },
          { full_name: "A/1", reason: "dup" },
          { full_name: "made/up", reason: "r" },
          ...["a/2", "a/3", "a/4", "a/5"].map((full_name) => ({ full_name, reason: "r" })),
        ],
      },
      candidates,
    );
    expect(picks.map((p) => p.repo.fullName)).toEqual(["a/1", "a/2", "a/3", "a/4", "a/5"]);
  });

  it("marks the card note as a weekly pick", () => {
    expect(pickNote("能直接接上 Claude Code")).toBe("GitHub 本週推薦：能直接接上 Claude Code");
  });
});
