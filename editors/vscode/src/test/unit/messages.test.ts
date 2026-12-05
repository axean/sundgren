import * as assert from "node:assert/strict";

import { parseFromPage } from "../../messages.js";

describe("parseFromPage", () => {
  it("accepts the page's messages", () => {
    assert.deepEqual(parseFromPage({ type: "ready" }), { type: "ready" });
    assert.deepEqual(parseFromPage({ type: "rendered", oid: "abc", rows: 3, extra: 1 }), {
      type: "rendered",
      oid: "abc",
      rows: 3,
    });
    assert.deepEqual(parseFromPage({ type: "choose", control: "repository" }), {
      type: "choose",
      control: "repository",
    });
    assert.deepEqual(parseFromPage({ type: "choose", control: "base" }), {
      type: "choose",
      control: "base",
    });
    const local = { type: "view", show: "local", branches: 12, commits: 50, pins: [], hides: [] };
    assert.deepEqual(parseFromPage(local), local);
    const mine = {
      type: "view",
      show: "mine",
      branches: 0,
      commits: 1,
      pins: ["a"],
      hides: ["origin/b"],
      since: 1_700_000_000,
      until: 1_700_086_399,
    };
    assert.deepEqual(parseFromPage(mine), mine);
    const byAuthor = { ...local, hideAuthors: ["ada@example.com"] };
    assert.deepEqual(parseFromPage(byAuthor), byAuthor);
    const commit = { kind: "commit", oid: "a".repeat(40) };
    assert.deepEqual(parseFromPage({ type: "select", selection: commit }), {
      type: "select",
      selection: commit,
    });
    assert.deepEqual(parseFromPage({ type: "select", selection: { kind: "lane", name: "b" } }), {
      type: "select",
      selection: { kind: "lane", name: "b" },
    });
    const oid = "b".repeat(40);
    assert.deepEqual(parseFromPage({ type: "openCommit", oid }), { type: "openCommit", oid });
  });

  it("rejects anything else", () => {
    for (const value of [
      undefined,
      "ready",
      {},
      { type: "rendered", oid: "abc" },
      { type: "x" },
      { type: "choose" },
      { type: "choose", control: "colour" },
      { type: "choose", control: "like" },
      { type: "reveal", line: 12 },
      { type: "inspect", branch: "b" },
      { type: "history" },
      { type: "view", show: "target", branches: 3, commits: 50, pins: [], hides: [] },
      { type: "view", show: "local", branches: 31, commits: 50, pins: [], hides: [] },
      { type: "view", show: "local", branches: 3, commits: 0, pins: [], hides: [] },
      { type: "view", show: "local", branches: 3, pins: [], hides: [] },
      { type: "view", show: "local", branches: 3, commits: 50 },
      { type: "view", show: "local", branches: 3, commits: 50, pins: ["--all"], hides: [] },
      { type: "view", show: "local", branches: 3, commits: 50, pins: [], hides: [""] },
      {
        type: "view",
        show: "local",
        branches: 3,
        commits: 50,
        pins: [],
        hides: [],
        hideAuthors: ["--all"],
      },
      { type: "view", show: "local", branches: 3, commits: 50, pins: [], hides: [], since: "x" },
      { type: "view", show: "local", branches: 3, commits: 50, pins: [], hides: [], until: 1.5 },
      { type: "view", show: "like", branches: 3, commits: 50, pins: [], hides: [] },
      { type: "select" },
      { type: "select", selection: { kind: "commit", oid: "HEAD" } },
      { type: "select", selection: { kind: "lane", name: "" } },
      { type: "select", selection: { kind: "tag", name: "v1" } },
      { type: "openCommit" },
      { type: "openCommit", oid: "HEAD" },
      { type: "openCommit", oid: "--all" },
    ]) {
      assert.equal(parseFromPage(value), undefined, JSON.stringify(value));
    }
  });
});
