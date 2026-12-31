// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Exercise, Target, Tool } from "./core.ts";

export interface Practice extends Exercise {
  remaining: Target[];
  strikes: number[];
  helped: boolean;
}

export function startPractice(exercise: Exercise, rotation: number): Practice {
  const shift = ((rotation % 9) + 9) % 9;
  const rotate = (digit: number) => ((digit - 1 + shift) % 9) + 1;
  const grid = (text: string) =>
    text.replace(/[1-9]/g, (d) => String(rotate(Number(d))));
  const target = ([cell, digit]: Target): Target => [cell, rotate(digit)];
  const step = {
    tech: exercise.step.tech,
    cells: [...exercise.step.cells],
    place: exercise.step.place && target(exercise.step.place),
    remove: exercise.step.remove.map(target),
  };
  return {
    puzzle: grid(exercise.puzzle),
    grid: grid(exercise.grid),
    // The solver represents digits 1–9 as bits 0–8. Wrap within those nine bits.
    masks: exercise.masks.map(
      (mask) => ((mask << shift) | (mask >>> (9 - shift))) & 0x1ff,
    ),
    step,
    remaining: step.place ? [step.place] : [...step.remove],
    strikes: Array(81).fill(0),
    helped: false,
  };
}

export function attempt(
  practice: Practice,
  cell: number,
  digit: number,
  tool: Tool,
): "wrong" | "next" | "solved" {
  if (tool !== (practice.step.place ? "set" : "strike")) return "wrong";
  const index = practice.remaining.findIndex(
    ([i, d]) => i === cell && d === digit,
  );
  if (index < 0) return "wrong";
  practice.remaining.splice(index, 1);
  if (tool === "set") {
    practice.grid =
      practice.grid.slice(0, cell) + digit + practice.grid.slice(cell + 1);
    practice.masks[cell] = 0;
  } else {
    const bit = 1 << (digit - 1);
    practice.masks[cell] &= ~bit;
    practice.strikes[cell] |= bit;
  }
  return practice.remaining.length ? "next" : "solved";
}

type Guide = Record<"de" | "en", [name: string, description: string]>;

// Numeric keys match the solver's Step.tech and saved learning progress.
const guides: Record<number, Guide> = {
  0: {
    de: [
      "Einzige Möglichkeit",
      "Prüfe Zeile, Spalte und Block eines leeren Feldes. Bleibt nur eine Ziffer übrig, trage sie ein.",
    ],
    en: [
      "Naked Single",
      "Check the row, column and box of an empty cell. If only one digit fits, enter it.",
    ],
  },
  1: {
    de: [
      "Einziger Platz",
      "Suche in einer Zeile, Spalte oder einem Block nach einer Ziffer, die nur in ein Feld passt. Trage sie dort ein.",
    ],
    en: [
      "Hidden Single",
      "Look for a digit with just one possible spot in a row, column or box. Enter it there.",
    ],
  },
  2: {
    de: [
      "Nacktes Paar",
      "Zwei Felder im Block haben genau dieselben zwei Kandidaten. Streiche beide im restlichen Block und in einer eventuell gemeinsamen Zeile oder Spalte.",
    ],
    en: [
      "Naked Pair",
      "Two cells in a box have exactly the same two candidates. Cross out both digits elsewhere in the box and in any row or column the pair shares.",
    ],
  },
  3: {
    de: [
      "Gesperrter Kandidat",
      "In einer Zeile oder Spalte passt eine Ziffer nur in einen einzigen Block. Streiche sie im Rest dieses Blocks.",
    ],
    en: [
      "Locked Candidate",
      "In a row or column, all possible spots for a digit lie in one box. Cross it out in the rest of that box.",
    ],
  },
  4: {
    de: [
      "Zeigendes Paar oder Trio",
      "In einem Block passt eine Ziffer nur in eine Zeile oder Spalte. Streiche sie im Rest dieser Zeile oder Spalte.",
    ],
    en: [
      "Pointing Tuple",
      "All spots for a digit in one box lie in the same row or column. Cross it out along that row or column outside the box.",
    ],
  },
  5: {
    de: [
      "Verteiltes nacktes Paar",
      "Zwei Felder derselben Zeile oder Spalte haben in verschiedenen Blöcken genau dieselben zwei Kandidaten. Streiche beide im Rest der Zeile oder Spalte.",
    ],
    en: [
      "Naked Pair (split)",
      "Two cells in different boxes on one row or column have exactly the same two candidates. Cross out both digits elsewhere on that line.",
    ],
  },
  6: {
    de: [
      "Verstecktes Paar",
      "In einer Zeile, Spalte oder einem Block passen zwei Ziffern nur in dieselben zwei Felder. Streiche dort alle anderen Kandidaten.",
    ],
    en: [
      "Hidden Pair",
      "In a row, column or box, two digits fit only in the same two cells. Cross out all other candidates in those cells.",
    ],
  },
  7: {
    de: [
      "Verteiltes verstecktes Paar",
      "In einer Zeile oder Spalte passen zwei Ziffern nur in zwei Felder in verschiedenen Blöcken. Streiche die übrigen Kandidaten aus diesen beiden Feldern.",
    ],
    en: [
      "Hidden Pair (split)",
      "In one row or column, two digits fit only in two cells in different boxes. Cross out the other candidates in those two cells.",
    ],
  },
  8: {
    de: [
      "Nacktes Trio",
      "Drei Felder im Block haben zusammen nur drei Kandidaten. Streiche diese im restlichen Block und in jeder Zeile oder Spalte, die alle drei Felder teilen.",
    ],
    en: [
      "Naked Triple",
      "Three cells in a box have just three possible digits between them. Cross out those digits elsewhere in the box and in any row or column shared by all three.",
    ],
  },
  9: {
    de: [
      "X-Wing",
      "In zwei Zeilen passt eine Ziffer nur in dieselben zwei Spalten. Streiche sie im Rest dieser Spalten. Du kannst Zeilen und Spalten auch vertauschen.",
    ],
    en: [
      "X-Wing",
      "In two rows, a digit fits only in the same two columns. Cross it out in those columns outside the two rows. You can also swap rows and columns.",
    ],
  },
  10: {
    de: [
      "Verteiltes nacktes Trio",
      "Drei Felder einer Zeile oder Spalte liegen in mehreren Blöcken und haben zusammen nur drei mögliche Ziffern. Streiche diese im Rest der Zeile oder Spalte.",
    ],
    en: [
      "Naked Triple (split)",
      "Three cells across boxes in one row or column have just three possible digits between them. Cross out those digits elsewhere on that line.",
    ],
  },
  11: {
    de: [
      "Verstecktes Trio",
      "In einer Zeile, Spalte oder einem Block passen drei Ziffern nur in drei Felder. Streiche dort alle anderen Kandidaten.",
    ],
    en: [
      "Hidden Triple",
      "In a row, column or box, three digits fit only in three cells. Cross out all other candidates in those three cells.",
    ],
  },
  12: {
    de: [
      "Verteiltes verstecktes Trio",
      "In einer Zeile oder Spalte passen drei Ziffern nur in drei Felder, die sich über mehrere Blöcke verteilen. Streiche die übrigen Kandidaten in diesen Feldern.",
    ],
    en: [
      "Hidden Triple (split)",
      "In one row or column, three digits fit only in three cells spread across boxes. Cross out the other candidates in those cells.",
    ],
  },
  13: {
    de: [
      "Nackter Vierer",
      "Vier Felder einer Zeile, Spalte oder eines Blocks haben zusammen nur vier mögliche Ziffern. Streiche diese Ziffern in den übrigen Feldern dieser Gruppe.",
    ],
    en: [
      "Naked Quadruple",
      "Four cells in a row, column or box have just four possible digits between them. Cross out those digits elsewhere in that row, column or box.",
    ],
  },
  14: {
    de: [
      "Y-Wing",
      "Ein Feld mit XY sieht über Zeile, Spalte oder Block zwei Flügel mit XZ und YZ. Ein Flügel muss Z enthalten. Streiche Z dort, wo du beide Flügel siehst.",
    ],
    en: [
      "Y-Wing",
      "An XY cell sees two wings with XZ and YZ along a row, column or box. One wing must hold Z. Cross out Z wherever both wings are visible.",
    ],
  },
  15: {
    de: [
      "Vermeidbares Rechteck",
      "Suche ein Rechteck in zwei Blöcken ohne Vorgaben an den Ecken. Die eigenen Einträge dürfen kein Muster AB/BA ergeben. Sonst wäre auch BA/AB eine Lösung.",
    ],
    en: [
      "Avoidable Rectangle",
      "Find a rectangle in two boxes with no given corners. Avoid completing the entered digits as AB/BA. Swapping them to BA/AB would give a second solution.",
    ],
  },
  16: {
    de: [
      "XYZ-Wing",
      "Ein Feld mit XYZ sieht zwei Flügel mit XZ und YZ über Zeile, Spalte oder Block. Eines der drei Felder muss Z enthalten. Streiche Z dort, wo alle drei sichtbar sind.",
    ],
    en: [
      "XYZ-Wing",
      "A cell with XYZ sees two wings with XZ and YZ along a row, column or box. One of the three must hold Z. Cross out Z wherever all three cells are visible.",
    ],
  },
  17: {
    de: [
      "Versteckter Vierer",
      "In einer Zeile, Spalte oder einem Block passen vier Ziffern nur in vier Felder. Streiche alle anderen Kandidaten in diesen vier Feldern.",
    ],
    en: [
      "Hidden Quadruple",
      "In a row, column or box, four digits are confined to four cells. Cross out all other candidates in those four cells.",
    ],
  },
  18: {
    de: [
      "Eindeutiges Rechteck",
      "Vier leere Ecken über zwei Blöcke dürfen kein vertauschbares Ziffernpaar bilden. Haben drei Ecken nur dieses Paar, muss die vierte eine andere Ziffer bekommen.",
    ],
    en: [
      "Unique Rectangle",
      "Four empty corners across two boxes cannot end up with a pair of swappable digits. If three corners have only that pair, the fourth must take a different digit.",
    ],
  },
  19: {
    de: [
      "Verstecktes Rechteck",
      "Vier Ecken in zwei Blöcken teilen A und B, eine hat nur A und B. Passt A in Zeile und Spalte der gegenüberliegenden Ecke nur ins Rechteck, schließe dort B aus.",
    ],
    en: [
      "Hidden Rectangle",
      "Four corners in two boxes share A and B, and one has only A and B. At the opposite corner, if both its row and column confine A to the rectangle, rule out B there.",
    ],
  },
  20: {
    de: [
      "Zeigendes Rechteck",
      "Vier Ecken in zwei Blöcken teilen ein Paar. Die einzige Zusatzziffer muss in eine dieser Ecken. Streiche sie dort, wo du alle Ecken mit dieser Ziffer siehst.",
    ],
    en: [
      "Pointing Rectangle",
      "Four corners in two boxes share a pair. One corner must use the only extra digit. Cross it out wherever all corners with that digit are visible.",
    ],
  },
  21: {
    de: [
      "Schwertfisch",
      "In drei Zeilen liegen alle Plätze für eine Ziffer in nur drei Spalten. Streiche sie im Rest dieser Spalten. Du kannst Zeilen und Spalten auch vertauschen.",
    ],
    en: [
      "Swordfish",
      "All spots for a digit in three rows lie in just three columns. Cross it out in the rest of those columns. You can also swap rows and columns.",
    ],
  },
  22: {
    de: [
      "Qualle",
      "In vier Zeilen liegen alle Plätze für eine Ziffer in nur vier Spalten. Streiche sie im Rest dieser Spalten. Du kannst Zeilen und Spalten auch vertauschen.",
    ],
    en: [
      "Jellyfish",
      "All spots for a digit in four rows lie in just four columns. Cross it out in the rest of those columns. You can also swap rows and columns.",
    ],
  },
  23: {
    de: [
      "Wolkenkratzer",
      "Zwei Zeilen oder Spalten haben je zwei Plätze für eine Ziffer. Zwei liegen auf einer Linie. Streiche die Ziffer dort, wo du beide versetzten Plätze siehst.",
    ],
    en: [
      "Skyscraper",
      "Two rows or two columns each have two spots for a digit. One pair lines up and the other is offset. Cross out the digit wherever both offset spots are visible.",
    ],
  },
  24: {
    de: [
      "Drachen mit zwei Leinen",
      "Eine Zeile und eine Spalte haben je zwei Plätze für eine Ziffer. Zwei davon teilen einen Block. Streiche die Ziffer dort, wo du beide äußeren Plätze siehst.",
    ],
    en: [
      "Two String Kite",
      "One row and one column each have two spots for a digit. Two distinct spots share a box, one from each line. Cross out the digit wherever both outer spots are visible.",
    ],
  },
  25: {
    de: [
      "Leeres Rechteck",
      "Im Block liegen alle Plätze für eine Ziffer auf zwei Armen, einer Zeile und einer Spalte. Eine äußere Linie hat nur zwei Plätze, einen auf Arm A. Streiche die Ziffer auf Arm B, wo du den zweiten Platz siehst.",
    ],
    en: [
      "Empty Rectangle",
      "In a box, a digit fits along two arms, one row and one column. An outside line has just two spots for it, one on the first arm. Cross it out on the other arm wherever the second spot is visible.",
    ],
  },
  26: {
    de: [
      "Farbkette",
      "Verbinde die einzigen zwei Plätze einer Ziffer in Zeile, Spalte oder Block. Färbe die Kette gedanklich abwechselnd ein. Streiche die Ziffer in ungefärbten Feldern, die beide Farben sehen.",
    ],
    en: [
      "Color Chain",
      "Link the only two spots for a digit in a row, column or box. Imagine alternating colors along the chain. Cross out the digit in uncolored cells that see both colors.",
    ],
  },
  27: {
    de: [
      "Farbwiderspruch",
      "Verbinde die einzigen zwei Plätze einer Ziffer in Zeile, Spalte oder Block. Färbe die Kette abwechselnd ein. Sehen sich zwei gleichfarbige Felder, streiche die Ziffer in der Kette auf allen Feldern dieser Farbe.",
    ],
    en: [
      "Color Contradiction",
      "Link the only two spots for a digit in a row, column or box. Alternate two colors along the chain. If two cells of one color see each other, cross out that digit on that color throughout the chain.",
    ],
  },
  28: {
    de: [
      "X-Wing mit Flosse",
      "Suche einen X-Wing mit Zusatzplätzen in nur einer Zeile und einem Block. Wende die X-Wing-Regel nur in diesem Block an. Du kannst Zeilen und Spalten vertauschen.",
    ],
    en: [
      "Finned X-Wing",
      "Look for an X-Wing with extra spots in just one row and one box. Make the usual X-Wing eliminations only inside that box. You can also swap rows and columns.",
    ],
  },
  29: {
    de: [
      "Schwertfisch mit Flosse",
      "Suche einen Schwertfisch mit Zusatzplätzen in nur einer Zeile und einem Block. Wende die Schwertfisch-Regel nur in diesem Block an. Du kannst Zeilen und Spalten vertauschen.",
    ],
    en: [
      "Finned Swordfish",
      "Look for a Swordfish with extra spots in just one row and one box. Make the usual Swordfish eliminations only inside that box. You can also swap rows and columns.",
    ],
  },
  30: {
    de: [
      "Qualle mit Flosse",
      "Suche eine Qualle mit Zusatzplätzen in nur einer Zeile und einem Block. Wende die Quallenregel nur in diesem Block an. Du kannst Zeilen und Spalten vertauschen.",
    ],
    en: [
      "Finned Jellyfish",
      "Look for a Jellyfish with extra spots in just one row and one box. Make the usual Jellyfish eliminations only inside that box. You can also swap rows and columns.",
    ],
  },
};

export function technique(tech: number, lang: "de" | "en") {
  const [name, description] = guides[tech][lang];
  return { name, description };
}
