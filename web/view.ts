// SPDX-License-Identifier: AGPL-3.0-or-later
import { icon, brand, type Icon } from "./icons.ts";
import { levels, translate, type Key } from "./strings.ts";
import {
  dailyKey,
  dailyModes,
  dayNumber,
  streak,
  newStats,
  type Profile,
} from "./storage.ts";
import { clock, digits, duplicates } from "./board.ts";
import { revision, version } from "./pwa.ts";
import { technique } from "./training.ts";
import type { Mode } from "./core.ts";
export const root = "https://github.com/mpwg/betterdoku";
export const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
export const put = (selector: string, html: string) => {
  $(selector).innerHTML = html;
};
export const button = (
  action: string,
  content: string,
  cls = "",
  label = "",
  attrs = "",
) =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  action +
  '" ' +
  (label ? 'aria-label="' + label + '" title="' + label + '" ' : "") +
  attrs +
  ">" +
  content +
  "</button>";
export const link = (href: string, label: string) =>
  '<a target="_blank" rel="noopener" href="' + href + '">' + label + "</a>";
export const modeIcons = {
  classic: "grid",
  assisted: "hint",
  arcade: "heart",
  eternal: "endless",
  custom: "custom",
} as const;
export const licenses = [
  ["AGPL-3.0-or-later", "./LICENSE"],
  ["Kermalis (Zlib)", "./LICENSE-Kermalis.md"],
  ["Inter (OFL)", "./assets/INTER-OFL.txt"],
  ["Rust (MIT)", "./assets/rust-notices.txt"],
  ["Credits", "./NOTICE.md"],
] as const;
export const versionLine =
  "Version " +
  version +
  " · Commit " +
  link(root + "/commit/" + revision, revision.slice(0, 12)) +
  " · " +
  link(root, "Repository");
export const number = (n: number, lang: string) => n.toLocaleString(lang);
export function levelBars(index: number) {
  return (
    '<span class="bars" aria-hidden="true">' +
    levels
      .map(
        (_, i) =>
          '<i class="' +
          (i <= index ? "on" : "") +
          '" style="height:' +
          (5 + 2 * i) +
          'px"></i>',
      )
      .join("") +
    "</span>"
  );
}
export function draftBoard(text: string) {
  const grid = text.replace(/\s/g, "").replace(/\./g, "0").padEnd(81, "0");
  const bad = duplicates(grid);
  return Array.from(
    { length: 81 },
    (_, i) =>
      '<input data-clue="' +
      i +
      '" inputmode="numeric" maxlength="1" autocomplete="off" aria-label="' +
      (Math.floor(i / 9) + 1) +
      ", " +
      ((i % 9) + 1) +
      '" value="' +
      (+grid[i] || "") +
      '" class="' +
      (bad.has(i) ? "bad" : "") +
      '">',
  ).join("");
}
export function views(p: Profile) {
  const prefs = p.settings;
  const t = (key: Key, values: Record<string, string | number> = {}) =>
    translate(prefs.lang, key, values);
  const bare = (id: string, key: Key, svg: Icon, cls = "bare") =>
    button(id, icon(svg), cls, t(key));
  const row = (id: string, text: string, svg?: Icon, extra = "", attrs = "") =>
    button(
      id,
      (svg ? icon(svg) : "") +
        "<span>" +
        text +
        "</span>" +
        extra +
        icon("next", 16),
      "option",
      "",
      attrs,
    );
  const primary = (id: string, key: Key) => button(id, t(key), "primary");
  const setting = (key: keyof typeof prefs) =>
    "<label>" +
    t(key) +
    '<input type="checkbox" id="' +
    key +
    '" ' +
    (prefs[key] ? "checked" : "") +
    "></label>";
  const select = (key: "lang" | "layout", options: Record<string, string>) =>
    "<label>" +
    t(key) +
    '<select id="' +
    key +
    '">' +
    Object.entries(options)
      .map(
        ([v, name]) =>
          '<option value="' +
          v +
          '" ' +
          (prefs[key] === v ? "selected" : "") +
          ">" +
          name +
          "</option>",
      )
      .join("") +
    "</select></label>";
  function header(active: string) {
    const nav = (
      [
        ["menu", "play", "grid"],
        ["daily", "daily", "daily"],
        ["train", "train", "train"],
        ["stats", "stats", "stats"],
      ] as const
    )
      .map(([id, k, svg]) =>
        button(id, icon(svg, 18) + t(k), active === id ? "current" : ""),
      )
      .join("");
    return (
      '<div class="top">' +
      button("menu", brand, "brand", t("menu")) +
      "<nav>" +
      nav +
      '</nav><div class="links">' +
      bare("help", "help", "help") +
      bare("settings", "settings", "settings") +
      '<a class="all" href="https://games.gehri.xyz/">' +
      t("all") +
      icon("out", 16) +
      "</a></div></div>"
    );
  }
  const group = (title: string, content: string) =>
    "<h3>" + title + "</h3>" + content;
  function run(mode: (typeof dailyModes)[number]) {
    const n = streak(p, mode, dayNumber());
    return n + " " + t(n === 1 ? "day" : "days");
  }
  function settings() {
    return (
      select("lang", { de: "Deutsch", en: "English" }) +
      select("layout", { auto: t("auto"), row: t("row"), block: t("block") }) +
      group(
        t("aids"),
        setting("focus") +
          setting("smart") +
          setting("complete") +
          setting("switchTool") +
          setting("autoNotes") +
          setting("autoBlock"),
      ) +
      group(
        t("appearance"),
        setting("timer") +
          setting("sound") +
          "<label>" +
          t("volume") +
          '<input id="volume" type="range" min="0" max="1" step="0.05" value="' +
          prefs.volume +
          '"></label>',
      ) +
      (document.fullscreenEnabled ? row("full", t("full"), "full") : "") +
      '<div class="license">' +
      versionLine +
      "<br>" +
      link(root + "/tree/" + revision, t("source")) +
      "<br>" +
      licenses.map(([label], i) => button("license-" + i, label)).join(" · ") +
      "</div>"
    );
  }
  function menu() {
    const groups = [
      ["assisted", "free", "grid"],
      ["classic", "classic", "set"],
      ["arcade", "arcade", "heart"],
      ["eternal", "eternal", "endless"],
      ["daily", "daily", "daily"],
      ["train", "train", "train"],
      ["custom", "custom", "custom"],
      ["stats", "stats", "stats"],
    ] as const;
    return (
      primary("close", "continue") +
      '<div class="choices">' +
      groups.map(([id, k, svg]) => button(id, icon(svg, 22) + t(k))).join("") +
      "</div>" +
      row("sessions", t("active"), "clock") +
      row("help", t("help"), "help") +
      row("settings", t("settings"), "settings")
    );
  }
  function sessions() {
    return (
      Object.entries(p.sessions)
        .reverse()
        .filter(
          ([, s]) =>
            s.game.status === "playing" ||
            (s.game.mode === "eternal" && s.game.status === "won"),
        )
        .map(([id, s]) => {
          const g = s.game;
          return row(
            "resume-" + id,
            t(g.mode) +
              " · " +
              t(levels[g.level]) +
              (s.day !== undefined
                ? "<small>" +
                  new Date(s.day * 86400000).toLocaleDateString(prefs.lang, {
                    timeZone: "UTC",
                  }) +
                  "</small>"
                : ""),
            modeIcons[g.mode],
            clock(g.seconds),
          );
        })
        .join("") + row("menu", t("menu"), "grid")
    );
  }
  function daily() {
    const now = dayNumber();
    return (
      "<p>" +
      t("newDaily") +
      "</p>" +
      dailyModes
        .map((m) =>
          group(
            t(m) + "<b>" + run(m) + "</b>",
            levels
              .map((k, i) => {
                const s = p.sessions[dailyKey(m, i, now)];
                const tag = s
                  ? s.game.status === "won"
                    ? icon("check", 16)
                    : clock(s.game.seconds)
                  : levelBars(i);
                return row(
                  "daily-" + m + "-" + i,
                  t(k),
                  undefined,
                  tag,
                  "data-daily",
                );
              })
              .join(""),
          ),
        )
        .join("")
    );
  }
  function train() {
    return (
      "<p>" +
      t("credit") +
      "</p>" +
      p.learned
        .map((score, id) => {
          const level = [0, 1, 5, 10, 16].indexOf(id);
          return (
            (level !== -1 ? group(t(levels[level]), "") : "") +
            row(
              "exercise-" + id,
              technique(id, prefs.lang).name,
              undefined,
              score >= 3
                ? icon("check", 17) + "<small>" + t("learned") + "</small>"
                : score + "/3",
            )
          );
        })
        .join("")
    );
  }
  function stats() {
    const data = dailyModes
      .map((m) => "<label>" + t(m) + "<strong>" + run(m) + "</strong></label>")
      .join("");
    return (
      group(t("series"), data) +
      "<label>" +
      t("arcadeRun") +
      "<strong>" +
      p.arcade +
      "</strong></label><label>" +
      t("learned") +
      "<strong>" +
      p.learned.filter((n) => n >= 3).length +
      " / 31</strong></label>" +
      (["assisted", "classic", "arcade", "eternal", "custom"] as const)
        .map(
          (mode) =>
            "<details><summary>" +
            t(mode) +
            "</summary>" +
            levels
              .map((key, i) => {
                const s = p.stats[mode + i] ?? newStats();
                const summary = [
                  [t("wins"), s.wins + " / " + s.starts],
                  [
                    t("rate"),
                    s.starts
                      ? Math.round((s.wins / s.starts) * 100) + " %"
                      : "–",
                  ],
                  [t("clean"), s.clean],
                  [t("best"), s.best === null ? "–" : clock(s.best)],
                  [t("top"), s.top === null ? "–" : number(s.top, prefs.lang)],
                  [t("longest"), s.longest],
                ];
                return group(
                  t(key),
                  "<dl>" +
                    summary
                      .map(
                        ([label, value]) =>
                          "<div><dt>" +
                          label +
                          "</dt><dd>" +
                          value +
                          "</dd></div>",
                      )
                      .join("") +
                    "</dl>",
                );
              })
              .join("") +
            "</details>",
        )
        .join("")
    );
  }
  function difficulty(mode: Mode) {
    const info =
      mode === "arcade"
        ? t("arcadeHelp")
        : mode === "eternal"
          ? t("eternalHelp")
          : "";
    return (
      (info ? "<p>" + info + "</p>" : "") +
      levels
        .map((key, i) => row("start-" + i, t(key), undefined, levelBars(i)))
        .join("")
    );
  }
  function result() {
    const g = p.sessions[p.active].game;
    const metrics = [
      [t("time"), clock(g.seconds)],
      [t("score"), number(g.score + g.run_score, prefs.lang)],
      [t("hints"), g.hints],
    ];
    return (
      "<dl>" +
      metrics
        .map(
          ([label, value]) =>
            "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>",
        )
        .join("") +
      "</dl>" +
      (g.status === "won" && g.techniques.length
        ? group(
            t("progress"),
            [...new Set(g.techniques)]
              .map(
                (id) =>
                  "<label>" +
                  technique(id, prefs.lang).name +
                  "<b>" +
                  (p.learned[id] >= 3 ? t("learned") : p.learned[id] + "/3") +
                  "</b></label>",
              )
              .join(""),
          )
        : "") +
      (g.daily
        ? primary("daily", "daily")
        : g.mode === "eternal" && g.status === "won"
          ? primary("nextRound", "nextRound")
          : primary("again", "again")) +
      row("menu", t("menu"), "grid")
    );
  }
  const custom = () =>
    "<p>" +
    t("paste") +
    '</p><div class="draft">' +
    draftBoard("") +
    '</div><textarea dir="ltr" spellcheck="false" aria-label="' +
    t("custom") +
    '" placeholder="' +
    ".".repeat(9) +
    '…" rows="3"></textarea><p id="validation" role="alert"></p>' +
    primary("import", "import");
  const help = () =>
    "<p>" +
    t("rules") +
    "</p>" +
    primary("intro", "intro") +
    "<p>" +
    t("notesHelp") +
    "</p><p>" +
    t("keyboard") +
    "</p><p>" +
    t("credit") +
    "</p><p>" +
    t("classicInfo") +
    "</p>" +
    row("train", t("train"), "train");
  const actions = () =>
    row("autonote", t("autonote"), "note") +
    row("recover", t("recover"), "undo") +
    row("export", t("export"), "custom") +
    row("sessions", t("active"), "clock") +
    row("help", t("help"), "help") +
    row("settings", t("settings"), "settings");
  const shell = (title: string, html: string) =>
    '<div class="dialogtop"><h2 id="dialog-title">' +
    title +
    "</h2>" +
    bare("close", "close", "close") +
    '</div><div class="body">' +
    html +
    "</div>";
  return {
    t,
    bare,
    row,
    primary,
    header,
    menu,
    settings,
    daily,
    train,
    stats,
    custom,
    help,
    actions,
    sessions,
    difficulty,
    result,
    shell,
  };
}
export function hearts(value: number, title: string) {
  return (
    '<span class="hearts" role="img" aria-label="' +
    title +
    " " +
    value / 4 +
    '">' +
    digits
      .slice(0, 3)
      .map(
        (n) =>
          "<i>" +
          icon("heart") +
          '<b style="width:' +
          Math.min(100, Math.max(0, (value - 4 * (n - 1)) * 25)) +
          '%">' +
          icon("heart") +
          "</b></i>",
      )
      .join("") +
    "</span>"
  );
}
