import assert from "node:assert/strict";
import test from "node:test";
import { defaults, type Settings } from "../src/model.ts";
import {
  putIn,
  settled,
  takeIn,
  type SharedSettings,
} from "../src/sync/settings.ts";

const repository = 7;
const take = (
  file: SharedSettings,
  settings: Settings = defaults,
  system: "dark" | "light" = "dark",
) => takeIn(settings, file, repository, system);
/** What a browser that has the file already sends after this change. */
function send(file: SharedSettings, change: Partial<Settings>) {
  const settings = { ...take(file), ...change };
  return putIn(settings, file, repository);
}

// Every value differs from its default.
const changed: Settings = {
  ...defaults,
  language: "fr",
  theme: "nord",
  otherTheme: "meadow",
  themeFromSystem: false,
  themeColors: { nord: { accent: "#ff8800" } },
  liquidGlass: false,
  glassTransparency: 60,
  motionSpeed: "Fast",
  terminalLife: false,
  codeFont: "fira-code",
  font: 18,
  ligatures: true,
  indent: 2,
  wrap: true,
  stickyLines: false,
  minimap: false,
  minimapLook: { transparency: 40, size: 150 },
  autoComplete: false,
  hoverInfo: false,
  liveCheck: false,
  vim: true,
  standard: "c23",
  cppStandard: "gnu++20",
  strictness: "strict",
  optimization: "2",
  runChecks: true,
  clear: false,
  parameterHelp: "Automatic",
  inlineErrors: false,
  reveal: "Manual",
  limit: 0,
  print: {
    ...defaults.print,
    design: "window",
    colors: "mono",
    paper: "letter",
    landscape: true,
    textSize: 10.5,
    border: false,
    lineNumbers: false,
    fileNames: false,
    header: false,
    pageNumbers: false,
    titlePage: true,
    contents: false,
    newPages: false,
    author: "Ada",
  },
};
// In the form of the desktop app, with its names (crates/settings there).
const inTheApp = {
  appearance: {
    language: "fr",
    follow_system: false,
    theme: "nord",
    dark_theme: "nord",
    light_theme: "meadow",
    theme_colors: { nord: { accent: "#ff8800" } },
    liquid_glass: false,
    glass_transparency: 60,
    motion: "fast",
    ascii_art: false,
  },
  editor: {
    font: "Fira Code",
    font_size: 18,
    ligatures: true,
    tab_width: 2,
    wrap: true,
    sticky_lines: false,
    minimap: false,
    completion: false,
    hover_info: false,
    live_problems: false,
    vim: true,
    minimap_transparency: 40,
  },
  build: {
    c_standard: "c23",
    cpp_standard: "gnu++20",
    strictness: "strict",
    optimization: "2",
    checks: true,
  },
  terminal: { clear: false },
  print: {
    design: "window",
    colors: "mono",
    paper: "letter",
    landscape: true,
    text_size: 10.5,
    border: false,
    line_numbers: false,
    file_names: false,
    header: false,
    page_numbers: false,
    title_page: true,
    contents: false,
    new_pages: false,
    author: "Ada",
  },
  web: {
    minimap_size: 150,
    parameter_help: "Automatic",
    inline_errors: false,
    open_terminal: "Manual",
    run_limit: 0,
  },
};

test("every shared setting goes to the file and back", () => {
  assert.deepEqual(putIn(changed, {}, repository), inTheApp);
  const { settingsSync: _, ...arrived } = take(inTheApp);
  assert.deepEqual(arrived, changed);
  // Going back to a default elsewhere removes the value.
  const { settingsSync: __, ...back } = take(
    {},
    settled(changed, changed, repository),
  );
  // Except where the app has another default, so that a missing value says nothing.
  assert.deepEqual(back, {
    ...defaults,
    glassTransparency: changed.glassTransparency,
  });
  // The same here.
  const known = settled(changed, changed, repository);
  assert.deepEqual(
    putIn({ ...defaults, settingsSync: known.settingsSync }, inTheApp, 7),
    { appearance: { glass_transparency: defaults.glassTransparency } },
  );
});

test("the glass keeps its value when the desktop app has its own default", () => {
  const glass = (value: number) => ({
    appearance: { glass_transparency: value },
  });
  // Nobody chose anything: nothing arrives, and nothing is sent.
  const fresh = take({});
  assert.equal(fresh.glassTransparency, defaults.glassTransparency);
  assert.deepEqual(putIn(fresh, {}, repository), {});
  // The app removes a value that is its default, here 45.
  const chosen = { ...fresh, glassTransparency: 45 };
  assert.deepEqual(putIn(chosen, {}, repository), glass(45));
  const sent = settled(chosen, chosen, repository);
  assert.equal(take({}, sent), sent);
  assert.deepEqual(putIn(sent, {}, repository), {});
  // The default of this side is a choice once someone goes back to it.
  const back = { ...sent, glassTransparency: defaults.glassTransparency };
  assert.deepEqual(putIn(back, glass(45), repository), glass(35));
  // A choice in the app arrives.
  assert.equal(take(glass(60), sent).glassTransparency, 60);
});

test("the defaults are those of the desktop app", () => {
  // A value that is missing in the file means the app's default, so another
  // default on this side has to be written in settings.ts apart.
  const { settingsSync: _, ...arrived } = take({
    appearance: {
      language: "",
      follow_system: true,
      light_theme: "light",
      dark_theme: "gray",
      theme: "gray",
      theme_colors: {},
      liquid_glass: true,
      glass_transparency: 35,
      motion: "normal",
      ascii_art: true,
    },
    editor: {
      font: "JetBrains Mono",
      font_size: 14,
      ligatures: false,
      tab_width: 4,
      wrap: false,
      minimap: true,
      minimap_transparency: 20,
      completion: true,
      hover_info: true,
      live_problems: true,
      vim: false,
    },
    build: {
      c_standard: "c17",
      cpp_standard: "c++23",
      strictness: "relaxed",
      optimization: "0",
      checks: false,
    },
    terminal: { clear: true },
    print: {
      design: "clover",
      colors: "light",
      paper: "a4",
      landscape: false,
      text_size: 9,
      border: true,
      line_numbers: true,
      file_names: true,
      header: true,
      page_numbers: true,
      title_page: false,
      contents: true,
      new_pages: true,
      author: "",
    },
  });
  assert.deepEqual(arrived, defaults);
});

test("a browser without a choice of its own sends nothing", () => {
  assert.deepEqual(putIn(defaults, {}, repository), {});
  const settings = takeIn(defaults, undefined, repository, "dark");
  assert.deepEqual(putIn(settings, {}, repository), {});
});

test("themes follow the system only as far as this side can", () => {
  const favorites = { appearance: { light_theme: "meadow" } };
  const night = take(favorites);
  assert.deepEqual(
    [night.theme, night.otherTheme, night.themeFromSystem],
    ["gray", "meadow", false],
  );
  const day = take(favorites, night, "light");
  assert.deepEqual([day.theme, day.otherTheme], ["meadow", "gray"]);
  // Looking changes nothing for the app.
  assert.deepEqual(putIn(day, favorites, repository), favorites);
  assert.equal(take(favorites, day, "light"), day);
});

test("values that only the desktop app has stay there", () => {
  const file = {
    appearance: {
      dark_theme: "later-dark",
      motion: "warp",
      glass_transparency: 90,
      theme_colors: {
        "later-dark": { accent: "#112233" },
        nord: { bar: "#445566", accent: "#112233" },
      },
    },
    editor: { font: "Comic Mono", font_size: 40, tab_width: "wide" },
  };
  const arrived = take(file);
  assert.deepEqual(
    [arrived.themeFromSystem, arrived.codeFont, arrived.font, arrived.indent],
    [true, defaults.codeFont, 24, 4],
  );
  assert.equal(arrived.glassTransparency, 80);
  assert.equal(take(file, arrived), arrived);
  assert.deepEqual(putIn(arrived, file, repository), file);
  // A change of something else leaves them alone too.
  assert.deepEqual(send(file, { wrap: true }), {
    ...file,
    editor: { ...file.editor, wrap: true },
  });
  assert.deepEqual(
    send(file, { themeColors: { nord: { fg: "#ffffff" } } }).appearance,
    {
      ...file.appearance,
      theme_colors: {
        "later-dark": { accent: "#112233" },
        nord: { bar: "#445566", fg: "#ffffff" },
      },
    },
  );
  const light = send(file, {
    theme: "light",
    otherTheme: "gray",
    themeFromSystem: false,
  });
  assert.equal(
    (light.appearance as Record<string, unknown>).dark_theme,
    "later-dark",
  );
});

test("the slowest speed stays, although the app has only one slow one", () => {
  const file = send({}, { motionSpeed: "Very slow" });
  assert.deepEqual(file, { appearance: { motion: "slow" } });
  const mine = { ...defaults, motionSpeed: "Very slow" as const };
  assert.equal(take(file, mine).motionSpeed, "Very slow");
});

test("another repository starts anew", () => {
  const before = settled(changed, changed, 1);
  assert.equal(take({ editor: { font_size: 20 } }, before).font, 20);
  assert.equal(take({ editor: { font_size: 20 } }, before).vim, true);
});
