use super::*;

fn graph(repo: &str, options: map::Options) -> Command {
    Command::Graph {
        repo: PathBuf::from(repo),
        options: Box::new(options),
        format: Format::Json,
    }
}

fn defaults() -> map::Options {
    map::Options {
        base: String::new(),
        show: map::Show::Local,
        branches: 12,
        commits: 50,
        protected: vec!["main".to_owned(), "master".to_owned()],
        pins: Vec::new(),
        hides: Vec::new(),
        hide_authors: Vec::new(),
        since: None,
        until: None,
    }
}

fn parse_ok(args: &[&str]) -> Command {
    parse(args.iter().copied()).unwrap()
}

fn parse_err(args: &[&str]) -> Error {
    parse(args.iter().copied()).unwrap_err()
}

#[test]
fn parses_graph() {
    assert_eq!(parse_ok(&["graph"]), graph(".", defaults()));
    let args = [
        "graph",
        "--repo",
        "/r",
        "--base",
        "dev",
        "--show=recent",
        "--branches",
        "5",
        "--commits",
        "70",
        "--protected",
        "release/*",
        "--protected",
        "main",
        "--pin",
        "a",
        "--pin",
        "b",
        "--hide-author",
        "ada@example.com",
    ];
    let options = map::Options {
        base: "dev".to_owned(),
        show: map::Show::Recent,
        branches: 5,
        commits: 70,
        protected: vec!["release/*".to_owned(), "main".to_owned()],
        pins: vec!["a".to_owned(), "b".to_owned()],
        hides: Vec::new(),
        hide_authors: vec!["ada@example.com".to_owned()],
        since: None,
        until: None,
    };
    assert_eq!(parse_ok(&args), graph("/r", options));
    for (mode, show) in [
        ("local", map::Show::Local),
        ("recent", map::Show::Recent),
        ("mine", map::Show::Mine),
    ] {
        let Command::Graph { options, .. } = parse_ok(&["graph", "--show", mode]) else {
            panic!("not graph");
        };
        assert_eq!(options.show, show);
    }
    let Command::Graph { format, .. } = parse_ok(&["graph", "--format", "text"]) else {
        panic!("not graph");
    };
    assert_eq!(format, Format::Text);
}

#[test]
fn parses_help_and_version() {
    assert_eq!(parse_ok(&[]), Command::Help);
    assert_eq!(parse_ok(&["--help"]), Command::Help);
    assert_eq!(parse_ok(&["graph", "-h"]), Command::Help);
    assert_eq!(parse_ok(&["-V"]), Command::Version);
}

#[test]
fn rejects_bad_arguments() {
    for args in [
        &["log"][..],
        &["graph", "main"],
        &["graph", "--commits", "0"],
        &["graph", "--show", "like"],
        &["contain", "a", "b"],
        &["outline", "x.py"],
        &["graph", "--show", "all"],
        &["graph", "--branches", "many"],
        &["graph", "--repo"],
        &["graph", "--colour"],
    ] {
        assert_eq!(parse_err(args).code, crate::EXIT_USAGE, "{args:?}");
    }
}
