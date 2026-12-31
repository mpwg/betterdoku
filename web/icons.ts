// SPDX-License-Identifier: AGPL-3.0-or-later
const paths = {
  settings:
    "M12 2l2 .4 1 2.2 2 .9 2.4-.7 2 3.5-1.6 1.8v3.8l1.6 1.8-2 3.5-2.4-.7-2 .9-1 2.2-2 .4-2-.4-1-2.2-2-.9-2.4.7-2-3.5 1.6-1.8v-3.8L2.6 8.3l2-3.5 2.4.7 2-.9 1-2.2Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  out: "M5 19 19 5M6 5h13v13",
  pause: "M8 5v14M16 5v14",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  daily:
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4M16 3v4M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1",
  train: "M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6m4-2v7",
  stats: "M4 20v-8h3v8zM11 20V4h3v16zM18 20V9h3v11z",
  plus: "M12 5v14M5 12h14",
  undo: "m9 4-6 6 6 6M3 10h12a5 5 0 0 1 0 10h-3",
  erase:
    "m3 13 10-10q1-1 2 0l6 6q1 1 0 2L11 21H9l-6-6q-1-1 0-2M7 9l8 8M9 21h12",
  set: "m4 16 13-13q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4",
  note: "M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM17.5 14.5v6M14.5 17.5h6",
  accent:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 7l1.5 3.3L17 11l-2.5 2.5.6 3.5-3.1-1.7L8.9 17l.6-3.5L7 11l3.5-.7z",
  strike: "M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0M3 21 21 3",
  hint: "M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4M12 17v-6m-2-2 2 2 2-2",
  close: "M6 6l12 12M6 18 18 6",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  down: "m6 9 6 6 6-6",
  next: "m9 6 6 6-6 6",
  check: "m4 12 5 5L20 6",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17v.2",
  heart:
    "M12 21C9 18 2 13 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-7 10-10 13z",
  row: "M2 8h4v8H2zM10 8h4v8h-4zM18 8h4v8h-4z",
  full: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  play: "M6 3v18l15-9z",
  endless: "M12 12C3-2-3 21 7 17c4-1 6-9 10-10 10-4 4 19-5 5Z",
  custom:
    "M15 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13q2 0 2-2v-7M10 12l9-10 3 3-10 10-4 1z",
  save: "M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13 1 4.6 4.6 0 0 1-1 9M9 15l3 3 5-6",
};
export type Icon = keyof typeof paths;
export function icon(name: Icon, size = 20) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === "more" ? 3.6 : name === "pause" ? 3 : 1.9) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
export const brand =
  '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="currentColor"><rect x="1" y="1" width="10" height="10" rx="3"/><rect x="13" y="13" width="10" height="10" rx="3"/><rect x="1" y="13" width="10" height="10" rx="3"/><path d="M18 0 Q19 5 24 6 Q19 7 18 12 Q17 7 12 6 Q17 5 18 0Z" fill="#ed9629"/></svg>Better<span>Doku</span>';
