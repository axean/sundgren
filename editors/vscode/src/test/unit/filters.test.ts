import * as assert from "node:assert/strict";

import type { Branch } from "../../graph.js";
import { hasShownAuthor, groups } from "../../webview/filters.js";

const mine: Branch = { name: "mine", local: false, authors: ["ada@example.com"] };
const theirs: Branch = { name: "theirs", local: false, authors: ["grace@example.com"] };
const shared: Branch = {
  name: "shared",
  local: true,
  authors: ["ada@example.com", "grace@example.com"],
};
const empty: Branch = { name: "empty", local: true, authors: [] };

describe("hasShownAuthor", () => {
  it("lists every branch when no author is thinned out", () => {
    for (const branch of [mine, theirs, shared, empty]) {
      assert.ok(hasShownAuthor(branch, new Set()));
    }
  });

  it("lists only branches with commits by a shown author", () => {
    const hidden = new Set(["ada@example.com"]);
    assert.ok(!hasShownAuthor(mine, hidden));
    assert.ok(hasShownAuthor(theirs, hidden));
    assert.ok(hasShownAuthor(shared, hidden));
    assert.ok(!hasShownAuthor(empty, hidden));
  });

  it("leaves the Remote group to the branches listed", () => {
    const hidden = new Set(["ada@example.com"]);
    const remote = groups(12).find((group) => group.label === "Remote");
    assert.ok(remote);
    const ticked = [mine, theirs, shared, empty]
      .filter((branch) => hasShownAuthor(branch, hidden))
      .filter((branch, rank) => remote.has(branch, rank))
      .map((branch) => branch.name);
    assert.deepEqual(ticked, ["theirs"]);
  });
});
