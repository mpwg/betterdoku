// SPDX-License-Identifier: AGPL-3.0-or-later
import { translate, type Key } from "./strings.ts";
import type { Lang } from "./storage.ts";
export const digits = Array.from({ length: 9 }, (_, i) => i + 1);
export function clock(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    (seconds >= 3600 ? Math.floor(seconds / 3600) + ":" : "") +
    pad(Math.floor(seconds / 60) % 60) +
    ":" +
    pad(seconds % 60)
  );
}
const block = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
export function peers(a: number, b: number) {
  return (
    Math.floor(a / 9) === Math.floor(b / 9) ||
    a % 9 === b % 9 ||
    block(a) === block(b)
  );
}
export function duplicates(grid: string) {
  const bad = new Set<number>();
  for (let i = 0; i < 81; i++)
    if (+grid[i])
      for (let j = 0; j < i; j++)
        if (grid[j] === grid[i] && peers(i, j)) {
          bad.add(i);
          bad.add(j);
        }
  return bad;
}
export function bit(n: number) {
  return 1 << (n - 1);
}
export function allowed(
  selection: number[],
  masks: number[],
  smart: boolean,
  n: number,
) {
  return (
    !selection.length || !smart || selection.some((i) => masks[i] & bit(n))
  );
}
export function coords(lang: Lang, i: number) {
  return translate(lang, "cell", {
    row: 1 + Math.floor(i / 9),
    col: (i % 9) + 1,
  });
}
export interface Board {
  puzzle: string;
  grid: string;
  notes: number[];
  accents: number[];
  strikes: number[];
  masks: number[];
}
export function createBoard(container: HTMLElement) {
  return Array.from({ length: 81 }, (_, i) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.setAttribute("role", "gridcell");
    cell.dataset.cell = String(i);
    if (i % 9 === 0) {
      const row = document.createElement("div");
      row.setAttribute("role", "row");
      container.append(row);
    }
    container.lastElementChild!.append(cell);
    return cell;
  });
}
const digitList = (mask: number) => digits.filter((n) => mask & bit(n));
function pencil(
  visible: number[],
  accent: number,
  strike: number,
  focus: number,
) {
  return (
    '<span class="pencil ' +
    (visible.length < 3 ? "sparse" : "") +
    '">' +
    visible
      .map((n) => {
        const classes = [
          accent & bit(n) ? "circled" : "",
          strike & bit(n) ? "crossed" : "",
          n === focus ? "lit" : "",
        ];
        return (
          '<span class="' +
          classes.join(" ") +
          '" style="grid-area:' +
          (Math.floor((n - 1) / 3) + 1) +
          "/" +
          (((n - 1) % 3) + 1) +
          '">' +
          n +
          "</span>"
        );
      })
      .join("") +
    "</span>"
  );
}
export function draw(
  cells: HTMLElement[],
  b: Board,
  lang: Lang,
  selected: number[],
  focus: number,
  pattern: number[] = [],
  targets: number[] = [],
) {
  const bad = duplicates(b.grid);
  const t = (key: Key) => translate(lang, key);
  cells.forEach((cell, i) => {
    const n = +b.grid[i];
    const note = b.notes[i],
      strike = b.strikes[i],
      accent = b.accents[i];
    const visible = digitList(note | strike);
    const label = [coords(lang, i)];
    const chosen = selected.includes(i);
    const classes = ["cell"];
    if (focus) {
      if (n === focus) classes.push("match");
      else if (!n && (!(b.masks[i] & bit(focus)) || strike & bit(focus)))
        classes.push("excluded");
    } else if (selected.some((s) => peers(s, i))) classes.push("peer");
    if (n && !+b.puzzle[i]) classes.push("entry");
    if (bad.has(i)) classes.push("bad");
    if (chosen) classes.push("chosen");
    if (pattern.includes(i)) classes.push("pattern");
    if (targets.includes(i)) classes.push("target");
    if (n) label.push(t(+b.puzzle[i] ? "given" : "input") + " " + n);
    else if (!visible.length) label.push(t("empty"));
    else {
      if (note) label.push(t("note") + " " + digitList(note).join(" "));
      if (accent) label.push(t("marked") + " " + digitList(accent).join(" "));
      if (strike) label.push(t("crossed") + " " + digitList(strike).join(" "));
    }
    if (bad.has(i)) label.push(t("conflict"));
    cell.className = classes.join(" ");
    cell.setAttribute("aria-label", label.join(", "));
    cell.setAttribute("aria-selected", String(chosen));
    cell.tabIndex = (selected[0] ?? 0) === i ? 0 : -1;
    const content = n
      ? String(n)
      : visible.length
        ? pencil(visible, accent, strike, focus)
        : "";
    if (content !== cell.innerHTML) cell.innerHTML = content;
  });
}
