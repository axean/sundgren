// The VS Code side: the "show history" command. It runs `sundgren graph` and shows the map in a
// panel.

import { availableParallelism } from "node:os";
import path from "node:path";

import * as vscode from "vscode";

import { parseGraph, type Graph, type ShowMode } from "./graph.js";
import {
  branchStates,
  branches,
  commitLinks,
  commitStats,
  defaultBranch,
  refsFingerprint,
  remoteUrl,
  repositoryRoot,
  submodules,
  type Branch,
} from "./git.js";
import { MAX_BRANCHES, type Control, type Meta, type View } from "./messages.js";
import { HistoryPanel, reloadPages } from "./panel.js";
import { repositoriesBelow, repositoryChoices, type Choice } from "./repositories.js";
import {
  locateSundgren,
  runSundgren,
  type Binary,
  type RunHandle,
  type RunResult,
} from "./sundgren.js";

/**
Optional arguments of `sundgren.showHistory`, for scripts and tests. The base defaults to the
`sundgren.base` setting, then the repository's default branch (asked for if there is none).
*/
export interface ShowArguments {
  readonly repository?: string;
  readonly base?: string;
  /** How the branches are chosen; local ones first by default. */
  readonly show?: ShowMode;
  /** How many branches besides the base, 0 to 30; 12 by default. */
  readonly branches?: number;
  /** Branches always shown. */
  readonly pins?: readonly string[];
}

/** How `sundgren.showHistory` ended (its first map); returned by the command, for tests. */
export type ShowResult =
  | {
      readonly kind: "shown";
      readonly base: string;
      readonly show: ShowMode;
      readonly lanes: number;
      readonly commits: number;
      readonly binary: string;
      /** Lanes the panel drew, or undefined if it didn't confirm in time. */
      readonly rendered: number | undefined;
    }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "cancelled" };

const CANCELLED = { kind: "cancelled" } as const;

/** The commit the extension was built from: set by esbuild (esbuild.mjs); "dev" without it. */
declare const SUNDGREN_COMMIT: string | undefined;

/** The extension's version and commit, and `sundgren --version` of `binary`. */
async function meta(context: vscode.ExtensionContext, binary: Binary): Promise<Meta> {
  const packageJson: unknown = context.extension.packageJSON;
  const version =
    typeof packageJson === "object" &&
    packageJson !== null &&
    "version" in packageJson &&
    typeof packageJson.version === "string"
      ? packageJson.version
      : "unknown";
  const result = await runSundgren(binary.path, ["--version"], path.dirname(binary.path)).done;
  const binaryVersion = result.code === 0 ? result.stdout.trim() : "sundgren (version unknown)";
  return {
    version,
    commit: typeof SUNDGREN_COMMIT === "string" ? SUNDGREN_COMMIT : "dev",
    binary: `${binaryVersion} (${binary.source})`,
  };
}

function failed(message: string): { readonly kind: "failed"; readonly message: string } {
  void vscode.window.showErrorMessage(`sundgren: ${message}`);
  return { kind: "failed", message };
}

/** The repository of the active editor's file, if it is in one. */
async function activeRepository(): Promise<string | undefined> {
  const uri = vscode.window.activeTextEditor?.document.uri;
  return uri?.scheme === "file" ? repositoryRoot(path.dirname(uri.fsPath)) : undefined;
}

/**
The repositories to pick from: each open folder's, those in folders below it (down to
`sundgren.repositoryDepth`), their submodules, and the active file's.
*/
async function findRepositories(current: string | undefined): Promise<Choice[]> {
  const depth = vscode.workspace.getConfiguration("sundgren").get<number>("repositoryDepth", 3);
  const found = await Promise.all(
    (vscode.workspace.workspaceFolders ?? []).map(async ({ uri }) => {
      const [top, below] = await Promise.all([
        repositoryRoot(uri.fsPath),
        repositoriesBelow(uri.fsPath, depth),
      ]);
      const repositories = [...(top === undefined ? [] : [top]), ...below];
      const withSubmodules = await Promise.all(
        repositories.map(async (repository) => [repository, ...(await submodules(repository))]),
      );
      return { root: top ?? uri.fsPath, repositories: withSubmodules.flat() };
    }),
  );
  return repositoryChoices(found, await activeRepository(), current);
}

/** Where the commands work when none is given: the last repository used, per workspace. */
const REPOSITORY_KEY = "sundgren.repository";

function choiceNote(choice: Choice): string {
  return [
    ...(choice.isCurrent ? ["current"] : []),
    ...(choice.isActive ? ["active file"] : []),
  ].join(", ");
}

/** Picks a repository, and remembers it for the next command. */
async function pickRepository(
  context: vscode.ExtensionContext,
  current: string | undefined,
): Promise<string | undefined> {
  const choices = await findRepositories(current);
  const picked = await vscode.window.showQuickPick(
    choices.map((choice) => ({
      label: choice.label,
      description: choiceNote(choice),
      detail: choice.path,
      path: choice.path,
    })),
    { placeHolder: "sundgren: the repository to read branches and history from" },
  );
  if (picked !== undefined) {
    await context.workspaceState.update(REPOSITORY_KEY, picked.path);
  }
  return picked?.path;
}

/** The repository a Source Control menu passes: the row's `rootUri`. */
function sourceControlRepository(argument: unknown): string | undefined {
  if (typeof argument !== "object" || argument === null) {
    return undefined;
  }
  const root: unknown = Reflect.get(argument, "rootUri");
  return root instanceof vscode.Uri && root.scheme === "file" ? root.fsPath : undefined;
}

function branchDescription(branch: Branch): string {
  if (branch.isCurrent) {
    return "current";
  }
  return branch.isRemote ? "remote" : "";
}

async function pickBranch(repository: string, placeholder: string): Promise<string | undefined> {
  const found = await branches(repository);
  if (found.length === 0) {
    return "HEAD";
  }
  const items: vscode.QuickPickItem[] = found.map((branch) => ({
    label: branch.name,
    description: branchDescription(branch),
  }));
  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: `sundgren: ${placeholder}`,
  });
  return picked?.label;
}

/** The base: the `sundgren.base` setting, else the default branch, else picked. */
async function chooseBase(repository: string, placeholder: string): Promise<string | undefined> {
  const setting = vscode.workspace.getConfiguration("sundgren").get<string>("base", "").trim();
  return (
    (setting === "" ? undefined : setting) ??
    (await defaultBranch(repository)) ??
    (await pickBranch(repository, placeholder))
  );
}

/**
History's base: as `chooseBase`, but the local branch of a remote default when there is one
(`origin/main` → `main`): History is about your branches.
*/
async function historyBase(repository: string): Promise<string | undefined> {
  const base = await chooseBase(repository, "Base: the reference line");
  const slash = base?.indexOf("/") ?? -1;
  if (base === undefined || slash < 0) {
    return base;
  }
  const local = base.slice(slash + 1);
  const found = await branches(repository);
  return found.some((branch) => branch.name === local) ? local : base;
}

/**
The repository to work in: given (and remembered), else the one used last, else the only one
found, else picked.
*/
async function chooseRepository(
  context: vscode.ExtensionContext,
  given: string | undefined,
): Promise<string | typeof CANCELLED | { readonly kind: "failed"; readonly message: string }> {
  if (given !== undefined) {
    await context.workspaceState.update(REPOSITORY_KEY, given);
    return given;
  }
  const choices = await findRepositories(undefined);
  const last = context.workspaceState.get<string>(REPOSITORY_KEY);
  const [only] = choices;
  if (last !== undefined && choices.some((choice) => choice.path === last)) {
    return last;
  }
  if (only !== undefined && choices.length === 1) {
    return only.path;
  }
  if (only === undefined) {
    return failed(
      (vscode.workspace.workspaceFolders ?? []).length === 0
        ? "open a folder in a git repository first."
        : "no git repository in the open folders.",
    );
  }
  return (await pickRepository(context, undefined)) ?? CANCELLED;
}

function findBinary(
  context: vscode.ExtensionContext,
  repository: string,
): Binary | { readonly kind: "failed"; readonly message: string } {
  const binary = locateSundgren({
    setting: vscode.workspace.getConfiguration("sundgren").get<string>("path", ""),
    bundled: context.asAbsolutePath(path.join("bundled", "sundgren")),
    repository,
    pathEnvironment: process.env["PATH"],
  });
  if (binary === undefined) {
    return failed("can't find the sundgren binary; set sundgren.path.");
  }
  return "error" in binary ? failed(binary.error) : binary;
}

/** Branches shown besides the base, by default. */
const DEFAULT_BRANCHES = 12;
/** Base commits read first, and added by each "Load older", by default. */
const DEFAULT_PAGE = 50;
/** How often an open History panel checks its refs, in seconds, by default. */
const DEFAULT_REFRESH = 5;
/** How often the panel looks at the `sundgren.historyRefresh` setting. */
const TICK_MS = 1000;
/** The first view's outcome when the panel closed or started another map first. */
const STOPPED = Symbol("stopped");

/** `sundgren graph` arguments for `view`. */
function graphArguments(
  repository: string,
  base: string,
  pins: readonly string[],
  view: View,
): string[] {
  const patterns = vscode.workspace
    .getConfiguration("sundgren")
    .get<string[]>("protected", ["main", "master"]);
  return [
    "graph",
    "--repo",
    repository,
    "--base",
    base,
    "--show",
    view.show,
    "--branches",
    String(view.branches),
    "--commits",
    String(view.commits),
    ...patterns.flatMap((pattern) => ["--protected", pattern]),
    ...[...pins, ...view.pins].flatMap((pin) => ["--pin", pin]),
    ...view.hides.flatMap((name) => ["--hide", name]),
    ...(view.since === undefined ? [] : ["--since", String(view.since)]),
    ...(view.until === undefined ? [] : ["--until", String(view.until)]),
    "--format",
    "json",
  ];
}

/** The `sundgren.historyPage` setting: base commits per page. */
function historyPage(): number {
  const page = vscode.workspace.getConfiguration("sundgren").get<number>("historyPage", 0);
  return Number.isSafeInteger(page) && page >= 1 ? page : DEFAULT_PAGE;
}

/** The `sundgren.historyRefresh` setting in milliseconds; 0 means never. */
function historyRefresh(): number {
  const seconds = vscode.workspace
    .getConfiguration("sundgren")
    .get<number>("historyRefresh", DEFAULT_REFRESH);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
}

/** What a run of `sundgren graph` gives the page: a graph, or why there is none. */
type Outcome =
  | { readonly type: "graph"; readonly graph: Graph }
  | { readonly type: "error"; readonly message: string };

function readGraph(result: RunResult): Outcome {
  let json: unknown;
  try {
    json = JSON.parse(result.stdout);
  } catch {
    json = undefined;
  }
  const graph = result.code === 0 ? parseGraph(json) : undefined;
  if (graph !== undefined) {
    return { type: "graph", graph };
  }
  const stderr = result.stderr.trim().replace(/^sundgren: /u, "");
  let message = stderr === "" ? `sundgren exited with ${String(result.code)}` : stderr;
  if (result.code === 0) {
    message = "sundgren printed something that isn't a sundgren.graph/4 document.";
  }
  return { type: "error", message };
}

/** The first view of `sundgren.showHistory`, from its arguments and the settings. */
function firstView(arguments_: ShowArguments | undefined): View {
  const branches = arguments_?.branches ?? DEFAULT_BRANCHES;
  return {
    show: arguments_?.show ?? "local",
    branches: Math.min(MAX_BRANCHES, Math.max(0, branches)),
    commits: historyPage(),
    pins: [],
    hides: [],
  };
}

/**
The map of branches around `base` in the history panel. Every view the page asks for (another
show mode, branch count, more history) runs `sundgren graph` again, nothing is cached. While the
panel shows, a change to the refs redraws it. Resolves once the first map is drawn.
*/
async function showHistory(
  context: vscode.ExtensionContext,
  arguments_: ShowArguments | undefined,
): Promise<ShowResult> {
  const repository = await chooseRepository(context, arguments_?.repository);
  if (typeof repository !== "string") {
    return repository;
  }
  const base = arguments_?.base ?? (await historyBase(repository));
  if (base === undefined) {
    return CANCELLED;
  }
  const binary = findBinary(context, repository);
  if ("kind" in binary) {
    return binary;
  }
  const pins = arguments_?.pins ?? [];
  const first = firstView(arguments_);
  let current = first;
  // The first view's outcome goes to the command's result; later ones only to the page.
  const outcomes = new vscode.EventEmitter<Outcome | typeof STOPPED>();
  const firstOutcome = new Promise<Outcome | typeof STOPPED>((resolve) => {
    const listener = outcomes.event((outcome) => {
      listener.dispose();
      resolve(outcome);
    });
  });
  let isFirst = true;
  const didFinish = (outcome: Outcome | typeof STOPPED): boolean => {
    if (!isFirst) {
      return false;
    }
    isFirst = false;
    outcomes.fire(outcome);
    return true;
  };
  let running: RunHandle | undefined;
  // A quiet run redraws the same view after the repository changed: no progress shown, and on an
  // error the map stays as it was. The outcome it drew, if any.
  const run = async (view: View, isQuiet = false): Promise<Outcome | undefined> => {
    running?.cancel();
    current = view;
    const handle = runSundgren(
      binary.path,
      graphArguments(repository, base, pins, view),
      repository,
      (chunk) => {
        const line = chunk.trim().split("\n").at(-1) ?? "";
        if (running === handle && line !== "" && !isQuiet) {
          panel.post({ type: "running", view, progress: line.replace(/^sundgren: /u, "") });
        }
      },
    );
    running = handle;
    let result: RunResult;
    if (isQuiet) {
      result = await handle.done;
    } else {
      panel.post({ type: "running", view });
      result = await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Window,
          title: `sundgren: mapping branches around ${base}`,
        },
        () => handle.done,
      );
    }
    if (running !== handle || result.isCancelled) {
      return undefined;
    }
    running = undefined;
    const outcome = readGraph(result);
    // The first is posted by the command, once it listens for the page drawing it.
    if (didFinish(outcome)) {
      return outcome;
    }
    if (isQuiet && outcome.type === "error") {
      return undefined;
    }
    panel.post(outcome);
    if (outcome.type === "graph") {
      void postStats(outcome.graph);
    }
    return outcome;
  };
  // Commit stats come after the map: git takes a while on big commits, the map doesn't wait.
  const stats = new Set<string>();
  const postStats = async (graph: Graph): Promise<void> => {
    const missing = graph.commits.map((commit) => commit.oid).filter((oid) => !stats.has(oid));
    if (missing.length === 0) {
      return;
    }
    for (const oid of missing) {
      stats.add(oid);
    }
    const found = await commitStats(repository, missing, availableParallelism());
    if (found.size > 0) {
      panel.post({ type: "stats", stats: Object.fromEntries(found) });
    }
  };
  const choose = async (control: Control): Promise<void> => {
    switch (control) {
      case "repository": {
        const picked = await pickRepository(context, repository);
        if (picked !== undefined && picked !== repository) {
          // Its branches are another repository's: no base or pins carried over.
          await vscode.commands.executeCommand("sundgren.showHistory", {
            repository: picked,
            show: current.show,
            branches: current.branches,
          } satisfies ShowArguments);
        }
        break;
      }
      case "base": {
        const picked = await pickBranch(repository, `Base: the reference line (now ${base})`);
        if (picked !== undefined) {
          await vscode.commands.executeCommand("sundgren.showHistory", {
            repository,
            base: picked,
            show: current.show,
            branches: current.branches,
          } satisfies ShowArguments);
        }
        break;
      }
      default:
    }
  };
  const remote = await remoteUrl(repository, base);
  const links = remote === undefined ? undefined : commitLinks(remote);
  const panel = HistoryPanel.open(context.extensionUri, `sundgren: History (${base})`, {
    view: (view) => {
      void run(view);
    },
    choose: (control) => {
      void choose(control);
    },
    select: () => {
      // Commits and lanes are clickable, but there are no actions yet.
    },
    openCommit: (oid) => {
      if (links !== undefined) {
        void vscode.env.openExternal(vscode.Uri.parse(links.prefix + oid, true));
      }
    },
  });
  // Redraw when the refs change: a commit, checkout, fetch or rebase, here or in a terminal.
  let fingerprint = await refsFingerprint(repository);
  let checked = Date.now();
  let isPolling = false;
  // Read through a function: the checks below run across awaits, while `run` may start.
  const isRunning = (): boolean => running !== undefined;
  const poll = setInterval(() => {
    const every = historyRefresh();
    const isDue = every > 0 && Date.now() - checked >= every;
    if (!isDue || isPolling || isRunning() || !panel.isVisible) {
      return;
    }
    checked = Date.now();
    isPolling = true;
    void (async () => {
      try {
        const now = await refsFingerprint(repository);
        if (now === undefined || now === fingerprint || isRunning()) {
          return;
        }
        if ((await run(current, true)) !== undefined) {
          fingerprint = now;
          panel.post({ type: "states", states: await branchStates(repository) });
        }
      } finally {
        isPolling = false;
      }
    })();
  }, TICK_MS);
  const stop = panel.onStop(() => {
    clearInterval(poll);
    running?.cancel();
    didFinish(STOPPED);
    stop.dispose();
  });
  panel.post({
    type: "setup",
    repository,
    base,
    view: first,
    step: historyPage(),
    states: await branchStates(repository),
    meta: await meta(context, binary),
    ...(links !== undefined && { host: links.host }),
  });
  void run(first);
  const outcome = await firstOutcome;
  outcomes.dispose();
  if (outcome === STOPPED) {
    return CANCELLED;
  }
  if (outcome.type === "error") {
    panel.post(outcome);
    return failed(outcome.message);
  }
  const rendered = panel.rendered();
  panel.post(outcome);
  void postStats(outcome.graph);
  const { show } = outcome.graph;
  return {
    kind: "shown",
    base,
    show: show.mode,
    lanes: outcome.graph.lanes.length,
    commits: outcome.graph.commits.length,
    binary: binary.path,
    rendered: await rendered,
  };
}

/** How long a build has to settle before reloading: it writes several files. */
const RELOAD_DELAY_MS = 300;

/**
In development (an Extension Development Host), follow new builds: reload the open pages in place
when a page's script or styles change, and the whole window when the extension itself does.
*/
function reloadOnBuild(context: vscode.ExtensionContext): vscode.Disposable[] {
  if (context.extensionMode !== vscode.ExtensionMode.Development) {
    return [];
  }
  const extensionFile = vscode.Uri.joinPath(context.extensionUri, "dist", "extension.js");
  // Every build rewrites every file, so the extension counts as changed only if its bytes did.
  const running = vscode.workspace.fs.readFile(extensionFile);
  let timer: NodeJS.Timeout | undefined;
  const changed = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void (async () => {
        const [before, now] = await Promise.all([
          running,
          vscode.workspace.fs.readFile(extensionFile),
        ]);
        if (Buffer.compare(before, now) === 0) {
          reloadPages();
        } else {
          await vscode.commands.executeCommand("workbench.action.reloadWindow");
        }
      })();
    }, RELOAD_DELAY_MS);
  };
  const watchers = [
    vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.joinPath(context.extensionUri, "dist"), "*.js"),
    ),
    vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.joinPath(context.extensionUri, "media"), "*.css"),
    ),
  ];
  return [
    ...watchers,
    ...watchers.flatMap((watcher) => [watcher.onDidChange(changed), watcher.onDidCreate(changed)]),
    {
      dispose: () => {
        clearTimeout(timer);
      },
    },
  ];
}

// The tree in the status bar, which opens the history. Right side, at priority 250: left of the
// built-in Git blame item (200), with room for others in between. `sundgren.show.statusBar`
// hides it.
function statusBarItem(): vscode.Disposable {
  const item = vscode.window.createStatusBarItem(
    "sundgren.statusBar",
    vscode.StatusBarAlignment.Right,
    250,
  );
  item.name = "sundgren";
  item.text = "$(sundgren-tree)";
  item.tooltip = "sundgren: Show History";
  item.command = "sundgren.showHistory";
  const update = (): void => {
    if (vscode.workspace.getConfiguration("sundgren").get<boolean>("show.statusBar", true)) {
      item.show();
    } else {
      item.hide();
    }
  };
  update();
  const listener = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("sundgren.show.statusBar")) {
      update();
    }
  });
  return vscode.Disposable.from(item, listener);
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    ...reloadOnBuild(context),
    statusBarItem(),
    // From a Source Control menu, the argument is the repository's row.
    vscode.commands.registerCommand("sundgren.showHistory", (arguments_?: ShowArguments) => {
      const repository = sourceControlRepository(arguments_);
      return showHistory(context, repository === undefined ? arguments_ : { repository });
    }),
  );
}

export function deactivate(): void {
  // Nothing to stop: running `sundgren` processes end on their own.
}
