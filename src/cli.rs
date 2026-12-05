//! Command line: `sundgren graph`.

use std::io::Write;
use std::path::PathBuf;

use crate::git;
use crate::map;
use crate::{EXIT_OK, Error, Result};

const USAGE: &str = "\
Git history as a branch map.

Usage: sundgren graph [--base REV] [--show MODE] [--branches N] [--commits N]
                      [--since DATE] [--until DATE] [--protected PATTERN]... [--pin BRANCH]...
                      [--hide BRANCH]... [--hide-author EMAIL]... [--format json|text]

graph: a map of branches around the tip of the base, time running down, as
sundgren.graph/4 JSON or as Unicode.
  --base REV          the reference lane (default: the remote's default branch, main or master)
  --show MODE         which other branches: local (default: local ones first), recent, mine
                      (commits by git user.email first)
  --branches N        how many branches besides the base and pinned ones (default 12)
  --commits N         how many commits of the base the page goes back (default 50)
  --since DATE        the page starts here instead (unix seconds, or as git log --since)
  --until DATE        the page ends here (default: now)
  --protected PATTERN branches drawn as protected; repeatable, * matches anything
                      (default main and master)
  --pin BRANCH        always show BRANCH; repeatable
  --hide BRANCH       never show BRANCH (not the base); repeatable
  --hide-author EMAIL leave out branches with no commits of their own by anyone else (pinned
                      ones stay); repeatable
  --format FORMAT     json (default) or text

Options:
  --repo DIR          a directory in the repository (default .)
  -h, --help          print this help
  -V, --version       print the version
";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Json,
    Text,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Command {
    Help,
    Version,
    Graph {
        repo: PathBuf,
        options: Box<map::Options>,
        format: Format,
    },
}

/// A subcommand's arguments: positionals, and `--option value` pairs.
struct Arguments {
    positional: Vec<String>,
    options: Vec<(String, String)>,
}

impl Arguments {
    fn all(&self, name: &str) -> Vec<String> {
        self.options
            .iter()
            .filter(|(flag, _)| flag == name)
            .map(|(_, value)| value.clone())
            .collect()
    }

    fn get(&self, name: &str) -> Option<&str> {
        self.options
            .iter()
            .rev()
            .find(|(flag, _)| flag == name)
            .map(|(_, value)| value.as_str())
    }
}

/// Split the arguments after a subcommand: options in `known` take a value. None if they ask for
/// help.
fn split(args: impl Iterator<Item = String>, known: &[&str]) -> Result<Option<Arguments>> {
    let mut args = args;
    let mut parsed = Arguments {
        positional: Vec::new(),
        options: Vec::new(),
    };
    let mut only_positional = false;
    while let Some(arg) = args.next() {
        if only_positional || !arg.starts_with('-') || arg == "-" {
            parsed.positional.push(arg);
            continue;
        }
        if arg == "--" {
            only_positional = true;
            continue;
        }
        if arg == "-h" || arg == "--help" {
            return Ok(None);
        }
        let (flag, inline) = match arg.split_once('=') {
            Some((flag, value)) if flag.starts_with("--") => {
                (flag.to_owned(), Some(value.to_owned()))
            }
            _ => (arg, None),
        };
        if !known.contains(&flag.as_str()) {
            return Err(Error::usage(format!("unknown option {flag:?}; see --help")));
        }
        let value = inline
            .or_else(|| args.next())
            .ok_or_else(|| Error::usage(format!("{flag} needs a value")))?;
        parsed.options.push((flag, value));
    }
    Ok(Some(parsed))
}

/// Parse the arguments after the program name.
pub fn parse<I, S>(args: I) -> Result<Command>
where
    I: IntoIterator<Item = S>,
    S: Into<String>,
{
    let mut args = args.into_iter().map(Into::into);
    let Some(first) = args.next() else {
        return Ok(Command::Help);
    };
    match first.as_str() {
        "-h" | "--help" | "help" => Ok(Command::Help),
        "-V" | "--version" => Ok(Command::Version),
        "graph" => {
            let known = [
                "--repo",
                "--base",
                "--show",
                "--branches",
                "--commits",
                "--protected",
                "--pin",
                "--hide",
                "--hide-author",
                "--since",
                "--until",
                "--format",
            ];
            let Some(parsed) = split(args, &known)? else {
                return Ok(Command::Help);
            };
            if !parsed.positional.is_empty() {
                return Err(Error::usage(
                    "graph takes no positional arguments; see --help",
                ));
            }
            let count = |flag: &str, default: usize, least: usize, most: usize| -> Result<usize> {
                match parsed.get(flag) {
                    None => Ok(default),
                    Some(v) => v
                        .parse()
                        .ok()
                        .filter(|n: &usize| (least..=most).contains(n))
                        .ok_or_else(|| {
                            Error::usage(format!(
                                "{flag} must be a number from {least} to {most}, not {v:?}"
                            ))
                        }),
                }
            };
            let show = match parsed.get("--show") {
                None | Some("local") => map::Show::Local,
                Some("recent") => map::Show::Recent,
                Some("mine") => map::Show::Mine,
                Some(other) => {
                    return Err(Error::usage(format!(
                        "--show must be local, recent or mine, not {other:?}"
                    )));
                }
            };
            let protected = parsed.all("--protected");
            Ok(Command::Graph {
                repo: PathBuf::from(parsed.get("--repo").unwrap_or(".")),
                options: Box::new(map::Options {
                    base: parsed.get("--base").unwrap_or_default().to_owned(),
                    show,
                    branches: count("--branches", 12, 0, 100)?,
                    commits: count("--commits", 50, 1, usize::MAX)?,
                    protected: if protected.is_empty() {
                        vec!["main".to_owned(), "master".to_owned()]
                    } else {
                        protected
                    },
                    pins: parsed.all("--pin"),
                    hides: parsed.all("--hide"),
                    hide_authors: parsed.all("--hide-author"),
                    since: parsed.get("--since").map(str::to_owned),
                    until: parsed.get("--until").map(str::to_owned),
                }),
                format: format(parsed.get("--format"), Format::Json)?,
            })
        }
        other => Err(Error::usage(format!(
            "unknown command {other:?}; see --help"
        ))),
    }
}

fn format(value: Option<&str>, default: Format) -> Result<Format> {
    match value {
        None => Ok(default),
        Some("json") => Ok(Format::Json),
        Some("text") => Ok(Format::Text),
        Some(other) => Err(Error::usage(format!(
            "--format must be json or text, not {other:?}"
        ))),
    }
}

pub fn main() -> i32 {
    match parse(std::env::args().skip(1)).and_then(|command| run(&command)) {
        Ok(()) => EXIT_OK,
        Err(e) => {
            eprintln!("sundgren: {}", e.msg);
            e.code
        }
    }
}

/// Run one parsed command line.
pub fn run(command: &Command) -> Result<()> {
    match command {
        Command::Help => {
            print!("{USAGE}");
            Ok(())
        }
        Command::Version => {
            println!("sundgren {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        Command::Graph {
            repo,
            options,
            format,
        } => {
            let mut options = map::Options::clone(options);
            if options.base.is_empty() {
                options.base = git::default_branch(repo)?;
            }
            let doc = map::map_document(repo, &options)?;
            let mut out = std::io::stdout().lock();
            match format {
                Format::Json => {
                    serde_json::to_writer(&mut out, &doc)
                        .map_err(|e| Error::failure(e.to_string()))?;
                    writeln!(out)?;
                }
                Format::Text => write!(out, "{}", map::text(&doc))?,
            }
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests;
