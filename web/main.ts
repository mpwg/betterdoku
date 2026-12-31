// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  init,
  type Game,
  type Mode,
  type Puzzle,
  type Tool,
  type Action,
  type Step,
} from "./core.ts";
import {
  initial,
  begin,
  finish,
  dayNumber,
  dailyKey,
  calendar,
  study,
  Database,
  type Daily,
  type Profile,
  type Layout,
} from "./storage.ts";
import {
  createBoard,
  draw,
  digits,
  allowed,
  bit,
  clock,
  coords,
  duplicates,
  type Board,
} from "./board.ts";
import { take, Supply } from "./supply.ts";
import { translate, levels, type Key, messages } from "./strings.ts";
import {
  technique,
  startPractice,
  attempt,
  type Practice,
} from "./training.ts";
import {
  views,
  $,
  put,
  number,
  button,
  hearts,
  levelBars,
  draftBoard,
  versionLine,
  licenses,
} from "./view.ts";
import { registerPwa } from "./pwa.ts";
import { icon } from "./icons.ts";

const dialog = $<HTMLDialogElement>("dialog");
const board = $("#board");
const cells = createBoard(board);
const tools: Tool[] = ["set", "note", "accent", "strike"];
const zeros = () => Array<number>(81).fill(0);
const tutorial = (core: Awaited<ReturnType<typeof init>>): Board => {
  // Generated from seed 124310 with a column permutation and digit relabeling.
  const grid =
    "036501000400302000125064007000000720000026043640703008584100070000000805760285430";
  const result = core.open({ puzzle: grid }, "custom", false);
  if ("error" in result) throw Error(result.error);
  const masks = result.masks;
  const notes = zeros();
  for (const i of [10, 11, 13]) notes[i] = masks[i];
  return {
    puzzle: grid,
    grid,
    notes,
    masks,
    accents: zeros(),
    strikes: zeros(),
  };
};
async function start() {
  const [core, pack] = await Promise.all([
    init(),
    fetch(new URL("./puzzles.json", import.meta.url)).then(
      (r) => r.json() as Promise<Puzzle[]>,
    ),
  ]);
  let db: Database | undefined;
  let profile: Profile | undefined;
  let storageError: Key | undefined;
  try {
    db = await Database.open();
    profile = await db.read(core.valid);
  } catch {
    storageError = db ? "corrupt" : "failed";
    db = undefined;
  }
  const p = profile ?? initial(navigator.languages);
  const prefs = p.settings;
  const ui = views(p);
  const { t, bare, primary, row } = ui;
  const supply = new Supply(p, () => {
    /* Stock is included with the next user save. */
  });
  const g = (): Game => p.sessions[p.active].game;
  let masks = zeros(),
    sel: number[] = [],
    focus = 0,
    tool: Tool = "set",
    lastTool: Tool | undefined;
  let practice: Practice | undefined,
    intro: Board | undefined,
    tutorialStage = 0;
  let step: Step | undefined,
    stage = 0;
  let modal = "",
    lastFocus: HTMLElement | undefined,
    mode: Mode = "assisted";
  let status: Key = "saved",
    offline: Key = "updating";
  let pending: Promise<void> | undefined,
    dirty = false,
    stale = false;
  let interacted = false,
    stamp = performance.now();
  let noticeTimer = 0;
  let audio: AudioContext | undefined;
  const playing = () => !intro && !practice;
  const strict = () => playing() && g().mode === "classic" && g().daily;
  function sound(error = false) {
    if (!prefs.sound || !prefs.volume) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") void audio.resume();
      const osc = audio.createOscillator(),
        gain = audio.createGain();
      osc.type = "sine";
      osc.frequency.value = error ? 170 : 720;
      gain.gain.value = prefs.volume * 0.22;
      gain.gain.exponentialRampToValueAtTime(0.00001, audio.currentTime + 0.09);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.1);
    } catch {
      /* Controls stay usable when audio is unavailable. */
    }
  }
  function notify(key: string) {
    if (!Object.hasOwn(messages, key)) return;
    $("#notice").textContent = t(key as Key);
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(
      () => ($("#notice").textContent = ""),
      3100,
    );
  }
  function footer() {
    put(
      "footer",
      '<div><span data-save="' +
        status +
        '">' +
        icon("save", 16) +
        t(status) +
        "</span>" +
        (status === "failed" && db ? button("retry", t("retry")) : "") +
        '<span data-offline="' +
        offline +
        '">' +
        t(offline) +
        "</span></div><div>" +
        versionLine +
        "</div>",
    );
  }
  function save() {
    if (stale || !db) {
      status = "failed";
      footer();
      return;
    }
    dirty = true;
    if (pending) return;
    status = "saving";
    footer();
    const database = db;
    pending = (async () => {
      try {
        while (dirty) {
          dirty = false;
          await database.write(p);
        }
        status = "saved";
      } catch (e) {
        status = "failed";
        if (e instanceof Error && e.message === "stale") {
          stale = true;
          show("stale");
        } else notify("failed");
      } finally {
        pending = undefined;
        footer();
      }
    })();
  }
  function dismiss() {
    if (stale) return;
    modal = "";
    dialog.close();
    document.body.classList.remove("paused");
    if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
    lastFocus = undefined;
    stamp = performance.now();
  }
  function show(id: string) {
    if (stale) id = "stale";
    if (!dialog.open) lastFocus = document.activeElement as HTMLElement;
    modal = id;
    let title: Key = "menu",
      html = "";
    switch (id) {
      case "menu":
        html = ui.menu();
        break;
      case "more":
        title = "more";
        html = ui.actions();
        break;
      case "sessions":
        title = "active";
        html = ui.sessions();
        break;
      case "settings":
        title = "settings";
        html = ui.settings();
        break;
      case "help":
        title = "help";
        html = ui.help();
        break;
      case "train":
        title = "train";
        html = ui.train();
        break;
      case "stats":
        title = "stats";
        html = ui.stats();
        break;
      case "daily":
        title = "daily";
        if (!p.calendar[dayNumber()]) {
          calendar(p, dayNumber(), pack);
          save();
        }
        html = ui.daily();
        break;
      case "level":
        title = mode === "assisted" ? "free" : mode;
        html = ui.difficulty(mode);
        break;
      case "custom":
        title = "custom";
        html = ui.custom();
        break;
      case "pause":
        title = "pause";
        html =
          primary("close", "resume") +
          row("menu", t("menu"), "grid") +
          row("settings", t("settings"), "settings") +
          '<div class="license">' +
          versionLine +
          "</div>";
        break;
      case "result":
        title = g().status === "won" ? "success" : "lost";
        html = ui.result();
        break;
      case "recover":
        title = "recover";
        html =
          "<p>" +
          t(g().mode === "eternal" ? "recovery-disabled" : "confirm") +
          "</p>" +
          (g().mode === "eternal" ? "" : primary("recoverNow", "recover"));
        break;
      case "stale":
        title = "failed";
        html = "<p>" + t("stale") + "</p>" + primary("load", "load");
        break;
      case "corrupt":
        title = "failed";
        html = "<p>" + t("corrupt") + "</p>";
        break;
      case "practiced":
        title = "practiceDone";
        html =
          "<p>" +
          t("progress") +
          " +" +
          (practice?.helped ? 0 : 3) +
          "</p>" +
          primary("train", "train") +
          row("exit", t("resume"), "play");
        break;
      case "taught":
        title = "practiceDone";
        html = "<p>" + t("introEnd") + "</p>" + primary("exit", "resume");
        break;
      default:
        return;
    }
    document.body.classList.toggle("paused", id === "pause");
    dialog.innerHTML = ui.shell(t(title), html);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    if (stale) dialog.querySelector('[data-action="close"]')?.remove();
  }
  function reset() {
    practice = undefined;
    intro = undefined;
    stage = 0;
    step = undefined;
    sel = [];
    focus = 0;
    tool = "set";
    lastTool = undefined;
  }
  function resume(id: string) {
    dismiss();
    reset();
    p.active = id;
    masks = core.apply(g(), { type: "tick", seconds: 0 }).masks;
    supply.refresh(g().level);
    stamp = performance.now();
    render();
    if (g().status !== "playing") show("result");
  }
  function open(
    source: Puzzle | { puzzle: string },
    name: Mode,
    day?: number,
    next = false,
    first = false,
  ) {
    let snapshot = core.open(source, name, day !== undefined);
    if ("error" in snapshot) {
      if (modal === "custom")
        $("#validation").textContent = t(
          snapshot.error === "complete"
            ? "solvedGrid"
            : (snapshot.error as Key),
        );
      else notify("invalid");
      return;
    }
    if (next) {
      const { puzzle, level, techniques, solution } = snapshot.game;
      snapshot = core.apply(g(), {
        type: "next",
        puzzle,
        level,
        techniques,
        solution,
      });
      delete p.sessions[p.active];
    }
    if (prefs.autoNotes && !(name === "classic" && day !== undefined))
      snapshot = core.apply(snapshot.game, { type: "autonote" });
    begin(p, snapshot.game, day);
    resume(p.active);
    if (first) {
      sel = [40];
      renderBoard();
    }
    if (!snapshot.game.techniques.length) notify("unrated");
    save();
  }
  function update(action: Action) {
    const previous = g();
    const snap = core.apply(previous, action);
    masks = snap.masks;
    if (action.type !== "tick" && action.type !== "hint") {
      stage = 0;
      step = undefined;
    }
    if (!snap.game.hearts && snap.game.mode === "arcade" && !snap.game.daily)
      p.arcade = 0;
    finish(p, snap.game, snap.earned);
    if (action.type === "tick") return;
    if (snap.event) notify(snap.event);
    else if (action.type === "recover") notify("recovered");
    sound(!!snap.event);
    if (action.type === "set" && !snap.event) sel = [];
    renderBoard();
    metadata();
    coach();
    save();
    if (g().status !== "playing") show("result");
  }
  function getBoard(): Board {
    if (intro) return intro;
    if (practice)
      return { ...practice, accents: zeros(), notes: practice.masks };
    return { ...g(), masks };
  }
  function smart() {
    return (
      !strict() && prefs.smart && playing() && sel.every((i) => !+g().grid[i])
    );
  }
  function renderBoard() {
    const b = getBoard();
    const targets =
      stage >= 3 && step
        ? (step.place
            ? [step.place]
            : (practice?.remaining ?? step.remove)
          ).map(([i]) => i)
        : [];
    draw(
      cells,
      b,
      prefs.lang,
      sel,
      focus,
      intro && tutorialStage > 0
        ? [10, 11]
        : stage >= 2 && step
          ? step.cells
          : [],
      intro && tutorialStage === 2 ? [13] : targets,
    );
    document
      .querySelectorAll<HTMLButtonElement>("[data-key]")
      .forEach((el, i) => {
        const n = i + 1;
        const count = b.grid.split(String(n)).length - 1;
        const complete = !strict() && prefs.complete && count === 9;
        el.disabled = !allowed(sel, b.masks, smart(), n);
        el.classList.toggle("done", complete);
        el.classList.toggle("active", n === focus);
        el.setAttribute("aria-pressed", String(n === focus));
      });
    document
      .querySelectorAll<HTMLButtonElement>("#tools button")
      .forEach((el, i) => {
        el.classList.toggle("active", tools[i] === tool);
        el.setAttribute("aria-pressed", String(tools[i] === tool));
      });
    const undo = document.querySelector<HTMLButtonElement>(
      '[data-action="undo"]',
    );
    if (undo) undo.disabled = !g().history.length || !playing();
  }
  function metadata() {
    const game = g();
    const training = practice || intro;
    const title = training
      ? t(practice ? "train" : "intro")
      : game.daily
        ? t("daily")
        : game.mode === "assisted"
          ? t("free")
          : t(game.mode);
    const badge = training
      ? ""
      : button(
          "levels",
          levelBars(game.level) + t(levels[game.level]) + icon("down", 14),
          "badge",
        );
    const clockHtml =
      '<div class="clock">' +
      (prefs.timer
        ? icon("clock", 17) + "<time>" + clock(game.seconds) + "</time>"
        : "") +
      bare("pause", "pause", "pause", "pause") +
      "</div>";
    put(
      "#meta",
      '<div class="headline"><h1>' +
        title +
        "</h1>" +
        badge +
        "</div>" +
        (training ? bare("exit", "back", "close") : clockHtml),
    );
    const heartsOn = game.mode === "arcade" || game.mode === "eternal";
    const points =
      '<span class="points">' +
      t("score") +
      " <strong>" +
      number(game.score + game.run_score, prefs.lang) +
      "</strong></span>";
    const info = game.daily
      ? t(game.mode)
      : game.mode === "eternal"
        ? t("round", { n: game.round })
        : "";
    put(
      "#status",
      training
        ? button("exit", icon("next", 15) + t("resume"), "exit")
        : points +
            "<span>" +
            info +
            "</span>" +
            (heartsOn
              ? hearts(game.hearts, t("hearts"))
              : button("intro", icon("help", 16) + t("intro"), "tutorial")),
    );
  }
  function coach() {
    const target = step?.place ?? practice?.remaining[0] ?? step?.remove[0];
    let text = "",
      action = "",
      heading = "";
    if (intro) {
      heading = t("intro") + " · " + (tutorialStage + 1) + "/3";
      text = t(
        (["introFocus", "introMark", "introStrike"] as const)[tutorialStage],
      );
    } else if (step && (practice || stage)) {
      const guide = technique(step.tech, prefs.lang);
      heading = guide.name;
      if (stage < 3) text = practice || stage === 2 ? guide.description : "";
      else if (target)
        text = t(step.place ? "placeAt" : "strikeAt", {
          cell: coords(prefs.lang, target[0]),
          digit: target[1],
        });
      if (practice && stage < 3)
        text +=
          " <b>" +
          (step.place
            ? t("doPlace")
            : t("remaining", { n: practice.remaining.length })) +
          "</b>";
      if (stage && stage < 3)
        action = button(
          "further",
          t(stage === 1 ? "pattern" : "conclusion") + icon("next", 14),
          "further",
        );
    }
    put(
      "#coach",
      heading
        ? '<div class="advice"><strong>' +
            heading +
            "</strong>" +
            (!practice && !intro ? bare("hide", "close", "close") : "") +
            "<p>" +
            text +
            "</p>" +
            action +
            "</div>"
        : "",
    );
  }
  function layout() {
    const horizontal = window.matchMedia(
      "(min-width: 820px), (min-aspect-ratio: 4/3) and (min-width: 640px)",
    ).matches;
    const row =
      prefs.layout === "row" ||
      (prefs.layout === "auto" &&
        !horizontal &&
        innerHeight < Math.min(innerWidth, 520) + 440);
    document.body.dataset.layout = row ? "row" : "block";
    document.body.classList.toggle("wide", horizontal);
  }
  function render() {
    document.documentElement.lang = prefs.lang;
    layout();
    put(
      "header",
      ui.header(playing() ? (g().daily ? "daily" : "menu") : "train"),
    );
    metadata();
    put(
      ".paneltop",
      button("menu", icon("plus", 19) + t("fresh"), "new") +
        bare(
          "layout",
          "layout",
          document.body.dataset.layout === "row" ? "grid" : "row",
        ),
    );
    put(
      "#tools",
      tools
        .map((k) =>
          button(k, icon(k, 22) + "<span>" + t(k) + "</span>", "", t(k)),
        )
        .join(""),
    );
    put(
      "#numbers",
      digits
        .map(
          (n) =>
            '<button type="button" data-key="' + n + '">' + n + "</button>",
        )
        .join(""),
    );
    put(
      "#actions",
      button(
        "undo",
        icon("undo", 22) + "<span>" + t("undo") + "</span>",
        "",
        t("undo"),
      ) +
        button(
          "erase",
          icon("erase", 22) + "<span>" + t("erase") + "</span>",
          "",
          t("erase"),
        ) +
        button(
          "hint",
          icon("hint", 23) + "<span>" + t("hint") + "</span>",
          "hint",
          t("hint"),
        ) +
        bare("more", "more", "more", "extra"),
    );
    renderBoard();
    coach();
    footer();
  }

  function hint() {
    if (intro) return;
    if (practice) {
      practice.helped = true;
      stage = Math.min(3, stage + 1);
      renderBoard();
      coach();
      return;
    }
    if (stage) {
      stage = Math.min(3, stage + 1);
      renderBoard();
      coach();
      return;
    }
    const result = core.hint(g());
    if (result.error) {
      sel = [result.cell!];
      focus = 0;
      renderBoard();
      notify(result.error);
      return;
    }
    if (!result.step) {
      notify("stuck");
      return;
    }
    step = result.step;
    stage = 1;
    focus = 0;
    update({ type: "hint", tech: step.tech });
  }
  function choose(indices: number[]) {
    const b = getBoard();
    if (indices.length === 1 && +b.puzzle[indices[0]]) {
      if (!strict() && prefs.focus)
        focus = focus === +b.grid[indices[0]] ? 0 : +b.grid[indices[0]];
      sel = [];
    } else {
      focus = 0;
      sel = indices.filter(
        (i) => !+b.puzzle[i] && (indices.length === 1 || !+b.grid[i]),
      );
      if (prefs.switchTool && playing()) {
        if (sel.length > 1 && tool === "set") {
          lastTool = tool;
          tool = "note";
        } else if (sel.length <= 1 && lastTool) {
          tool = lastTool;
          lastTool = undefined;
        }
      }
    }
    renderBoard();
  }
  function enter(n: number) {
    if (!sel.length) {
      if ((!strict() && prefs.focus) || intro) focus = focus === n ? 0 : n;
      if (intro && tutorialStage === 0 && n === 7) {
        tutorialStage++;
        tool = "accent";
        coach();
      }
      renderBoard();
      return;
    }
    if (intro) {
      const i = sel[0];
      if (tutorialStage === 1 && tool === "accent" && n === 7 && i === 10) {
        intro.accents[i] = bit(7);
        tool = "strike";
        tutorialStage++;
        sel = [];
      } else if (
        tutorialStage === 2 &&
        tool === "strike" &&
        n === 7 &&
        i === 13
      ) {
        intro.strikes[i] = bit(7);
        intro.notes[i] = bit(9);
        show("taught");
      } else notify("tryAgain");
      coach();
      renderBoard();
      return;
    }
    if (practice) {
      const outcome = attempt(practice, sel[0], n, tool);
      if (outcome === "wrong") notify("tryAgain");
      if (outcome === "solved") {
        study(p, practice.step.tech, practice.helped);
        save();
        show("practiced");
      }
      sound(outcome === "wrong");
      renderBoard();
      coach();
      return;
    }
    if (!allowed(sel, masks, smart(), n)) {
      notify("conflict");
      return;
    }
    const indices = smart() ? sel.filter((i) => masks[i] & bit(n)) : sel;
    update({
      type: tool,
      cells: indices,
      digit: n,
      auto: prefs.autoBlock && !strict(),
    });
  }
  function customInput() {
    const text = $<HTMLTextAreaElement>("textarea").value.replace(/\s/g, "");
    open({ puzzle: text }, "custom");
  }
  function act(id: string) {
    if (stale && id !== "load") return;
    if (id.startsWith("license-")) {
      const [title, path] = licenses[Number(id.slice(8))];
      const text = document.createElement("pre");
      text.textContent = "…";
      dialog.innerHTML = ui.shell(title, button("settings", t("back")));
      dialog.scrollTop = 0;
      $(".body").append(text);
      fetch(new URL(path, import.meta.url))
        .then((r) => r.text())
        .then((contents) => (text.textContent = contents))
        .catch(() => (text.textContent = t("error")));
      return;
    }
    if (tools.includes(id as Tool)) {
      lastTool = undefined;
      tool = id as Tool;
      renderBoard();
      return;
    }
    if (id.startsWith("start-")) {
      const level = Number(id.slice(6));
      open(take(p, pack, level), mode);
      return;
    }
    if (id.startsWith("daily-")) {
      const [, m, l] = id.split("-"),
        level = Number(l),
        day = dayNumber(),
        name = m as Daily;
      const key = dailyKey(name, level, day);
      if (p.sessions[key]) {
        resume(key);
        save();
      } else open(calendar(p, day, pack)[name + level], name, day);
      return;
    }
    if (id.startsWith("exercise-")) {
      const tech = Number(id.slice(9));
      dismiss();
      reset();
      practice = startPractice(
        core.exercise(tech),
        Math.floor(p.learned[tech] / 3),
      );
      step = practice.step;
      tool = step.place ? "set" : "strike";
      render();
      return;
    }
    if (id.startsWith("resume-")) {
      resume(id.slice(7));
      save();
      return;
    }
    switch (id) {
      case "close":
        if (modal === "practiced" || modal === "taught") {
          resume(p.active);
          return;
        }
        dismiss();
        break;
      case "load":
        location.reload();
        break;
      case "retry":
        save();
        break;
      case "exit":
        resume(p.active);
        break;
      case "intro":
        dismiss();
        reset();
        intro = tutorial(core);
        tutorialStage = 0;
        render();
        break;
      case "classic":
      case "assisted":
      case "arcade":
      case "eternal":
        mode = id;
        show("level");
        break;
      case "levels":
        mode = g().mode;
        show(g().daily ? "daily" : mode === "custom" ? "custom" : "level");
        break;
      case "import":
        customInput();
        break;
      case "again":
      case "nextRound": {
        const game = g();
        open(
          game.mode === "custom"
            ? { puzzle: game.puzzle }
            : take(p, pack, game.level),
          game.mode,
          undefined,
          id === "nextRound",
        );
        break;
      }
      case "layout":
        prefs.layout = document.body.dataset.layout === "row" ? "block" : "row";
        render();
        save();
        break;
      case "full":
        void (document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen());
        break;
      case "undo":
        if (playing()) update({ type: "undo" });
        break;
      case "erase":
        if (playing()) update({ type: "erase", cells: sel });
        break;
      case "recoverNow":
        dismiss();
        update({ type: "recover" });
        break;
      case "autonote":
        dismiss();
        if (strict()) notify("classicInfo");
        else if (playing()) update({ type: "autonote" });
        break;
      case "export": {
        const clues = g().puzzle;
        navigator.clipboard
          ?.writeText(clues)
          .then(() => notify("copied"))
          .catch(() => {});
        dialog.innerHTML = ui.shell(
          t("export"),
          "<textarea readonly>" + clues + "</textarea>",
        );
        $<HTMLTextAreaElement>("textarea").select();
        break;
      }
      case "further":
      case "hint":
        hint();
        break;
      case "hide":
        stage = 0;
        step = undefined;
        renderBoard();
        coach();
        break;
      case "more":
        show(playing() ? "more" : "help");
        break;
      default:
        show(id);
    }
  }
  let drag: { pointer: number; cells: number[] } | undefined;
  let pressing: HTMLButtonElement | undefined;
  function preview(el?: HTMLButtonElement) {
    pressing?.classList.remove("pressed");
    pressing = el;
    pressing?.classList.add("pressed");
  }
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !e.isPrimary || dialog.open) return;
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLElement>("[data-cell]");
    if (cell) {
      drag = { pointer: e.pointerId, cells: [Number(cell.dataset.cell)] };
      board.setPointerCapture(e.pointerId);
    } else {
      const digit = target.closest<HTMLButtonElement>("[data-key]:enabled");
      if (digit) preview(digit);
    }
  });
  board.addEventListener("pointermove", (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    const cell = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-cell]");
    if (cell) {
      const i = Number(cell.dataset.cell);
      if (!drag.cells.includes(i)) {
        drag.cells.push(i);
        cells[i].classList.add("dragged");
        cells[drag.cells[0]].classList.add("dragged");
      }
    }
  });
  function cancel() {
    preview();
    drag = undefined;
    for (const el of cells) el.classList.remove("dragged");
  }
  document.addEventListener("pointercancel", cancel);
  document.addEventListener("pointerup", (e) => {
    if (
      drag &&
      e.pointerId === drag.pointer &&
      document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-cell]")
    ) {
      const indices = drag.cells;
      const i = indices[0];
      if (e.shiftKey) choose([...new Set([...sel, ...indices])]);
      else choose(indices);
      if (e.pointerType === "mouse") cells[i].focus({ preventScroll: true });
    }
    cancel();
  });
  document.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!target) return;
    interacted = true;
    if (target.dataset.cell !== undefined) {
      if (e.detail === 0) choose([Number(target.dataset.cell)]);
      return;
    }
    if (target.dataset.key) {
      enter(Number(target.dataset.key));
      return;
    }
    const id = target.dataset.action;
    if (id) act(id);
  });
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    act("close");
  });
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientY < r.top ||
      e.clientX > r.right ||
      e.clientY > r.bottom
    )
      act("close");
  });
  dialog.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (modal !== "custom") return;
    if (el.tagName === "TEXTAREA") put(".draft", draftBoard(el.value));
    if (el.dataset.clue !== undefined) {
      el.value = el.value.replace(/[^1-9]/g, "");
      const inputs = Array.from(
        dialog.querySelectorAll<HTMLInputElement>("[data-clue]"),
      );
      const grid = inputs.map((i) => i.value || ".").join("");
      $<HTMLTextAreaElement>("textarea").value = grid;
      const bad = duplicates(grid);
      inputs.forEach((field, i) => field.classList.toggle("bad", bad.has(i)));
      if (el.value) inputs[Number(el.dataset.clue) + 1]?.focus();
    }
  });
  dialog.addEventListener("change", (e) => {
    if (modal !== "settings") return;
    const el = e.target as HTMLInputElement;
    if (el.id === "lang") prefs.lang = el.value as "en" | "de";
    else if (el.id === "layout") prefs.layout = el.value as Layout;
    else if (el.id === "volume") prefs.volume = Number(el.value);
    else if (el.type === "checkbox")
      Object.assign(prefs, { [el.id]: el.checked });
    if (el.id === "volume" || el.id === "sound") sound();
    render();
    save();
    if (el.id === "lang") {
      show("settings");
      $("#lang").focus();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (dialog.open || e.altKey || e.metaKey || e.ctrlKey) return;
    interacted = true;
    const key = e.key.toLowerCase();
    if (/^[1-9]$/.test(key)) enter(+key);
    else if (["s", "n", "m", "x"].includes(key))
      act(tools[["s", "n", "m", "x"].indexOf(key)]);
    else if (key === "z") act("undo");
    else if (key === "delete" || key === "backspace") act("erase");
    else if (key === "escape") {
      sel = [];
      focus = 0;
      renderBoard();
    } else if (key.startsWith("arrow")) {
      const pos = Number(
        (document.activeElement as HTMLElement)?.dataset.cell ?? sel[0] ?? 0,
      );
      const target =
        (pos +
          81 +
          ({ arrowup: -9, arrowdown: 9, arrowleft: -1, arrowright: 1 }[key] ??
            0)) %
        81;
      choose(e.shiftKey ? [...new Set([...sel, target])] : [target]);
      cells[target].focus({ preventScroll: true });
    } else return;
    e.preventDefault();
  });
  function tick() {
    const now = performance.now();
    if (document.hidden || modal || !playing() || g().status !== "playing") {
      stamp = now;
      return;
    }
    const seconds = Math.floor((now - stamp) / 1000);
    if (seconds <= 0) return;
    stamp += seconds * 1000;
    update({ type: "tick", seconds });
    if (prefs.timer && document.querySelector("time"))
      $("time").textContent = clock(g().seconds);
    if (interacted && g().seconds % 10 === 0) save();
  }
  document.addEventListener("visibilitychange", () => {
    cancel();
    stamp = performance.now();
    if (document.hidden && interacted) save();
    if (!document.hidden && modal === "daily") show("daily");
  });
  window.addEventListener("pagehide", () => {
    if (interacted) save();
  });
  window.addEventListener("resize", layout);
  if (p.active) resume(p.active);
  else open(pack[0], "assisted", undefined, false, true);
  if (storageError === "corrupt") show("corrupt");
  if (storageError) notify(storageError);
  window.setInterval(tick, 250);
  registerPwa(
    async () => {
      await pending;
      return (
        status === "saved" &&
        !drag &&
        !pressing &&
        !(modal === "custom" && dialog.querySelector("textarea")?.value)
      );
    },
    (state) => {
      offline = state;
      footer();
    },
  );
}
start().catch((e) => {
  console.error(e);
  $("#notice").textContent = translate(
    initial(navigator.languages).settings.lang,
    "boot",
  );
});
