# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Removed

- `sundgren contain`, `relate-repos`, `origin` and `outline`; `graph` is the only command.
- `sundgren graph --like`, `--fuzzy`, `--compare-repo` and `--name`.
- VS Code: Show Containment, Inspect, Show Origin, Show Outline, and Show History With Another
  Repository. Show History is the only command; the status bar tree opens it.
- VS Code History panel: Show "Like a branch…".

### Changed

- `sundgren graph --format json` prints `sundgren.graph/4`: no `threshold`, `other`, `show.like`,
  lane `score` or commit `marks`, and no mode `like`.

## [2.1.1] - 2026-11-07

### Changed

- No more preview or prototype labels: not on the Marketplace, in the docs, or in `sundgren --help`
  ([#53]).
- The docs' History demo shows each branch's stage and state, and its commits' files and lines
  changed, from git output recorded with the demo ([#53]).

## [2.1.0] - 2026-11-07

### Added

- VS Code: History works in submodules and other nested repositories. The repository is picked
  once and remembered per workspace; **Repository** in the toolbar picks another, and the Source
  Control view's repository menu opens History there ([#36]).
- VS Code: a sundgren tree in the status bar ([#37]).
- VS Code: the repository picker also lists repositories in folders below the open folders, down
  to `sundgren.repositoryDepth` levels (3 by default). Worktrees and submodules are not searched
  for there: a folder needs its own `.git` folder ([#37]).
- VS Code History panel: click a commit's hash to open it on GitHub, or GitLab on any other host,
  from the repository's remote ([#39]).
- VS Code History panel: each commit's files changed and lines added and removed, left of its
  hash (a merge's against its first parent) ([#39]).
- VS Code History panel: column names in the header: Time, Branch, Changes, Commit, Message,
  Author ([#39]).
- VS Code History panel: redraws by itself when a branch, tag or HEAD moves. It checks the refs
  every `sundgren.historyRefresh` seconds (5; 0 turns it off) while it shows, and runs
  `sundgren graph` again only when they changed. The scroll position and selection stay ([#50]).
- VS Code History panel: lane labels show the branch's stage and state as symbols, in named
  columns: Branch, Counts, Stage, State. The stage (Draft, Loose, Steady, Budding, Lagging,
  Tangled, Remote, Done) comes from whether the branch is merged into the base and how it stands
  against its remote branch, coloured by how much it asks for attention. The state shows those
  facts in three slots: merged or not, the remote branch, the work tree. They replace the label's
  local/remote column and its badges. A circled ? next to the column names explains each symbol
  ([#51]).

### Changed

- VS Code: everything the extension adds to VS Code's own UI says "sundgren:": buttons, menu
  entries, tooltips, pickers and panel tabs (**sundgren: History (main)**) ([#37]).
- VS Code: the status bar tree, the Source Control title button and the Source Control
  repository menu each have a `sundgren.show.*` setting that hides them ([#37]).
- VS Code History panel: the files changed are split by kind, added/modified/deleted, in green,
  amber and red (`2/3/1`), showing only the kinds there are. Renames and type changes count as
  modified, copies as added ([#49]).

### Fixed

- `sundgren graph` follows `.mailmap`: commit authors and emails, branch authors, and the
  `user.email` that `--show mine` looks for. The History panel's Authors list merges a person's
  emails with it ([#38]).
- `sundgren graph` gives the same JSON on every run: where lines of two lanes share cells, which
  lane they belong to no longer changed from run to run (it also changed their colour in the
  panel and the docs demo) ([#47]).

## [2.0.0] - 2026-11-01

### Changed

- `sundgren graph` draws where branches stand against a base branch: a vertical map, newest on
  top, routed like a circuit board, with the base as the reference line and local and remote refs
  as twin lanes. It prints `sundgren.graph/3` JSON, or Unicode with `--format text`. It replaces
  `sundgren.graph/1` and the `REV` and `-n` arguments ([#34]).
- VS Code: **sundgren: Show History** shows that map ([#34]).

### Added

- `sundgren graph` picks branches with `--show local|recent|mine`, `--branches`, `--pin` and
  `--hide`, and the page with `--commits`, `--since` and `--until` ([#34]).
- VS Code History panel: a time axis, short hashes, whole commit messages on hover, a branch list
  to tick, author and date (calendar) filters, folded runs of commits, and **Load older** ([#34]).

## [1.1.1] - 2026-10-31

### Added

- The VS Code extension is on the Marketplace, as a preview ([#29]).

### Fixed

- Code in the panels and the docs shows as typed: the fonts' ligatures no longer draw `->` as an
  arrow or `>=` as ≥ ([#29]).

## [1.1.0] - 2026-10-31

### Changed

- One look for the panels and the docs site (`style/`), with the Inter and JetBrains Mono fonts
  ([#29]).

## [1.0.0] - 2026-10-31

### Changed

- sundgren is now a git history visualizer. The coverage delta tool (`sundgren run`, `diff`,
  `presets`, `ingest`) and the extension's "pluck a test" are removed ([#23]).

### Added

- `sundgren graph [REV]` prints the history of a revision laid out as a graph, as
  `sundgren.graph/1` JSON ([#23]).
- VS Code: **sundgren: Show History** shows a branch's history as a graph in a panel ([#23]).
- Docs: a History graph page with a live demo, and a Development menu listing the previews of
  `main` and of every open pull request ([#23]).

[2.1.1]: https://github.com/axean/sundgren/releases/tag/v2.1.1
[2.1.0]: https://github.com/axean/sundgren/releases/tag/v2.1.0
[2.0.0]: https://github.com/axean/sundgren/releases/tag/v2.0.0
[1.1.1]: https://github.com/axean/sundgren/releases/tag/v1.1.1
[1.1.0]: https://github.com/axean/sundgren/releases/tag/v1.1.0
[1.0.0]: https://github.com/axean/sundgren/releases/tag/v1.0.0
[#23]: https://github.com/axean/sundgren/pull/23
[#29]: https://github.com/axean/sundgren/pull/29
[#34]: https://github.com/axean/sundgren/pull/34
[#36]: https://github.com/axean/sundgren/pull/36
[#37]: https://github.com/axean/sundgren/pull/37
[#38]: https://github.com/axean/sundgren/pull/38
[#39]: https://github.com/axean/sundgren/pull/39
[#47]: https://github.com/axean/sundgren/pull/47
[#49]: https://github.com/axean/sundgren/pull/49
[#50]: https://github.com/axean/sundgren/pull/50
[#51]: https://github.com/axean/sundgren/pull/51
[#53]: https://github.com/axean/sundgren/pull/53
