// Pieces of the history page: the footer and toolbar controls. Runs in the webview.

import type { Meta } from "../messages.js";

const REPOSITORY_URL = "https://github.com/axean/sundgren";
const AUTHOR = "Axel E. Andersson";

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/** A commit id as shown: its first 7 characters. */
export function short(oid: string): string {
  return oid.slice(0, 7);
}

/** The footer: what this is, which versions, where it comes from, and who made it. */
export function footer(meta: Meta | undefined): HTMLElement {
  const node = element("footer", "footer");
  const repository = element("a", "", "github.com/axean/sundgren");
  repository.href = REPOSITORY_URL;
  const parts: (string | HTMLElement)[] = [element("span", "footer-name", "sundgren")];
  if (meta !== undefined) {
    parts.push(`extension ${meta.version} (${meta.commit})`, meta.binary);
  }
  parts.push(repository, `by ${AUTHOR}`);
  for (const [index, part] of parts.entries()) {
    if (index > 0) {
      node.append(element("span", "footer-dot", "·"));
    }
    node.append(part);
  }
  return node;
}

/** A toolbar button: `label` and the current `value`, with a caret; `onClick` changes it. */
export function controlButton(
  label: string,
  value: string,
  help: string,
  onClick: () => void,
): HTMLButtonElement {
  const button = element("button", "control");
  button.type = "button";
  button.title = help;
  const shown = element("span", "control-value", value);
  shown.title = value;
  button.append(element("span", "control-label", label), shown);
  button.append(element("span", "control-caret", "▾"));
  button.addEventListener("click", onClick);
  return button;
}

/** The Repository control, if the page was told its repository: the folder's name, on a click another. */
export function repositoryControl(
  repository: string | undefined,
  onClick: () => void,
): HTMLButtonElement[] {
  if (repository === undefined) {
    return [];
  }
  const name = repository.split(/[\\/]/u).findLast((part) => part !== "") ?? repository;
  const help = `${repository}\nClick to pick another: an open folder's repository, one of its submodules, or the active file's.`;
  return [controlButton("Repository", name, help, onClick)];
}
