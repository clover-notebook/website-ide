import { host } from "../host/host.ts";
import { msg } from "../i18n/translate.ts";
// Shown in Help, Shortcuts.
export const shortcuts = [
  [msg("Run file or all cells"), "F8"],
  [msg("Run current cell"), "Ctrl + Enter"],
  [msg("Run and advance"), "Shift + Enter"],
  [msg("Stop"), "Shift + F8"],
  [msg("Start the debugger"), "Ctrl + F8"],
  [msg("Debugger · Continue"), "F8"],
  [msg("Debugger · Step over / into / out"), "F10 / F7 / Shift + F7"],
  [msg("Add or remove a breakpoint"), "F9"],
  [msg("Command palette"), "Ctrl + K"],
  [msg("New file"), "Ctrl + Alt + N"],
  [msg("Open files"), "Ctrl + O"],
  [msg("Explorer · Select all / clear"), "Ctrl + A / Esc"],
  [msg("Explorer · Rename file or folder"), "F2"],
  [msg("Explorer · Open / close folder"), msg("Right / Left")],
  [msg("Explorer · Copy / paste files"), "Ctrl + C / V"],
  [msg("Explorer · Duplicate selected"), "Ctrl + D"],
  [msg("Explorer · Download selected"), "Ctrl + Shift + S"],
  [msg("Explorer · Delete selected"), msg("Delete||key")],
  [msg("Tabs · Move left / right"), msg("Ctrl + Shift + Left / Right")],
  [msg("Two files side by side"), "Shift + F4"],
  [msg("Highlight autosave status"), "Ctrl + S"],
  [msg("Download active file"), "Ctrl + Shift + S"],
  [msg("Print or export file"), "Ctrl + P"],
  [msg("Toggle terminal"), "Ctrl + `"],
  [msg("Toggle sidebar"), "Ctrl + B"],
  [msg("Find and replace"), "Ctrl + F"],
  [msg("Search workspace"), "Ctrl + Shift + F"],
  [msg("Go to definition"), msg("F12 / Ctrl + click")],
  [msg("Switch between source and header"), "F4"],
  [msg("Go back / forward after a jump"), "Ctrl + F12 / Ctrl + Shift + F12"],
  [msg("Rename symbol"), "F2"],
  [msg("Find references"), "Shift + F12"],
  [msg("Fix problem"), "Ctrl + ."],
  [msg("Code menu"), "Shift + F10"],
  [msg("Go to line"), "Ctrl + G"],
  [msg("Hex viewer · Find / go to offset"), "Ctrl + F / Ctrl + G"],
  [msg("Toggle comment"), "Ctrl + /"],
  [msg("Indent / move back"), "Tab / Shift + Tab"],
  [msg("Code map · Inspect a block"), msg("Enter / Space")],
  [msg("Code map · Move a block"), msg("Arrow keys")],
  [msg("Visual editor · Connect two ports"), msg("Enter / Space on each")],
  [msg("Visual editor · Move a block"), msg("Arrows / Shift + arrows")],
  [msg("Visual editor · Undo / redo"), "Ctrl + Z / Ctrl + Shift + Z"],
  [msg("Format code"), "Alt + Shift + F"],
  [msg("Complete"), "Ctrl + Space"],
  [
    msg("Parameter hints · hover or place caret inside a call"),
    msg("Hold Ctrl"),
  ],
  [msg("Show function parameters"), "Ctrl + Shift + Space"],
  [msg("Zoom in / out"), "Alt + Shift + = / −"],
  [msg("Reset zoom"), "Alt + Shift + 0"],
  [msg("Settings"), "Ctrl + ,"],
] as const;
// What the editor around Clover does with its own keys, or has no use for.
const alone =
  /^(Command palette|New file|Open files|Explorer|Tabs|Two files|Highlight|Download active|Print|Toggle terminal|Toggle sidebar|Search workspace|Switch between|Go back|Start the debugger|Debugger|Add or remove|Settings$)/;
/** Those that work here. */
export const shownShortcuts = shortcuts.filter(
  ([name]) => !host || !alone.test(name),
);
export type ShortcutName = (typeof shortcuts)[number][0];
export const shortcutKey = (name: ShortcutName) =>
  shortcuts.find(([label]) => label === name)![1];
