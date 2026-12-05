// Messages between the extension and its pages. No VS Code, no DOM.

import type { CommitStat } from "./git.js";
import { isShowMode, type Graph, type ShowMode } from "./graph.js";

/** About the extension and the binary it runs, for the page's footer. */
export interface Meta {
  readonly version: string;
  readonly commit: string;
  /** `sundgren --version` of the binary, and where it was found. */
  readonly binary: string;
}

/** From the extension to the history page. */
export type ToPage =
  | {
      /** A new map: what it is of, before the first graph. */
      readonly type: "setup";
      /** The repository's path; the docs demo has none. */
      readonly repository?: string;
      readonly base: string;
      /** The view shown first, or last when the page reloads. */
      readonly view: View;
      /** How many more base commits "Load older" asks for. */
      readonly step: number;
      readonly meta?: Meta;
      /** Where commit hashes open, e.g. `github.com`; plain text without it. */
      readonly host?: string;
    }
  /** `sundgren graph` is running for `view`; `progress` is the last line it printed on stderr. */
  | { readonly type: "running"; readonly view?: View; readonly progress?: string }
  | { readonly type: "graph"; readonly graph: Graph }
  | { readonly type: "error"; readonly message: string }
  /** Stats of commits on the map, by oid; they come after the graph, and add up. */
  | { readonly type: "stats"; readonly stats: Readonly<Record<string, CommitStat>> };

/**
What the history map shows: branches chosen by `show`, the first `branches` of them and `pins`,
less `hides`, over `commits` first-parent commits of the base.
*/
export interface View {
  readonly show: ShowMode;
  readonly branches: number;
  readonly commits: number;
  /** Branches ticked on in the page's branch list. */
  readonly pins: readonly string[];
  /** Branches ticked off. */
  readonly hides: readonly string[];
  /** Authors (emails) unticked: their commits are thinned out, and branches with none by anyone
  else are left out. */
  readonly hideAuthors?: readonly string[];
  /** The page's bounds, unix seconds: from `since` (instead of `commits` back) to `until`. */
  readonly since?: number;
  readonly until?: number;
}

/** Branches shown besides the base, at most. */
export const MAX_BRANCHES = 30;

/** Something clicked on the history map. */
export type Selection =
  | { readonly kind: "commit"; readonly oid: string }
  | { readonly kind: "lane"; readonly name: string };

/** A control in the toolbar: what the user wants to change. */
export type Control = "repository" | "base";

const CONTROLS = new Set<string>(["repository", "base"]);

/**
From the page to the extension: it has loaded; it has drawn the graph of `oid`; the user asked to
change `control`, for another view, clicked, or asked to open a commit on its host.
*/
export type FromPage =
  | { readonly type: "ready" }
  | { readonly type: "rendered"; readonly oid: string; readonly rows: number }
  | { readonly type: "choose"; readonly control: Control }
  | ({ readonly type: "view" } & View)
  | { readonly type: "select"; readonly selection: Selection }
  | { readonly type: "openCommit"; readonly oid: string };

type Fields = Readonly<Record<string, unknown>>;

function isObject(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A commit id: hex only, so it can't be taken for an option or another kind of revision. */
function isOid(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{4,64}$/u.test(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** A branch name as the page sends it: not empty, and not something git or sundgren reads as an option. */
function isBranchName(value: unknown): value is string {
  return (
    typeof value === "string" && value !== "" && !value.startsWith("-") && !value.includes("\0")
  );
}

function isTimeOrMissing(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === "number" && Number.isSafeInteger(value));
}

function isBranchNames(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((name) => isBranchName(name));
}

/** Emails as the page sends them: not empty, and not something git or sundgren reads as an option. */
function isEmails(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((email) => isBranchName(email));
}

function parseView(value: Fields): FromPage | undefined {
  const { show, branches, commits, pins, hides, hideAuthors, since, until } = value;
  if (
    !isShowMode(show) ||
    !isCount(branches) ||
    branches > MAX_BRANCHES ||
    !isCount(commits) ||
    commits < 1 ||
    !isBranchNames(pins) ||
    !isBranchNames(hides) ||
    (hideAuthors !== undefined && !isEmails(hideAuthors)) ||
    !isTimeOrMissing(since) ||
    !isTimeOrMissing(until)
  ) {
    return undefined;
  }
  return {
    type: "view",
    show,
    branches,
    commits,
    pins,
    hides,
    ...(hideAuthors !== undefined && { hideAuthors }),
    ...(since !== undefined && { since }),
    ...(until !== undefined && { until }),
  };
}

function parseSelection(value: unknown): Selection | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  const { kind, oid, name } = value;
  if (kind === "commit") {
    return isOid(oid) ? { kind, oid } : undefined;
  }
  return kind === "lane" && typeof name === "string" && name !== "" ? { kind, name } : undefined;
}

/** The messages about the map: another view, a click, a commit to open. */
function parseHistoryMessage(value: Fields): FromPage | undefined {
  switch (value["type"]) {
    case "view": {
      return parseView(value);
    }
    case "select": {
      const selection = parseSelection(value["selection"]);
      return selection === undefined ? undefined : { type: "select", selection };
    }
    case "openCommit": {
      const { oid } = value;
      return isOid(oid) ? { type: "openCommit", oid } : undefined;
    }
    default: {
      return undefined;
    }
  }
}

/** `value` as a message from a page, or undefined if it isn't one. */
export function parseFromPage(value: unknown): FromPage | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  switch (value["type"]) {
    case "ready": {
      return { type: "ready" };
    }
    case "rendered": {
      const { oid, rows } = value;
      return typeof oid === "string" && typeof rows === "number"
        ? { type: "rendered", oid, rows }
        : undefined;
    }
    case "choose": {
      const { control } = value;
      return typeof control === "string" && CONTROLS.has(control)
        ? { type: "choose", control: control as Control }
        : undefined;
    }
    default: {
      return parseHistoryMessage(value);
    }
  }
}
