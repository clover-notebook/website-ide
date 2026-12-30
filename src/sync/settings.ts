import { codeFontIds, codeFonts } from "../codeFonts.ts";
import { glassRange } from "../glassTransparency.ts";
import { languageIds } from "../i18n/languages.ts";
import { minimapRanges } from "../minimap.ts";
import {
  cppStandards,
  defaults,
  fontSizes,
  indentations,
  parameterHelps,
  reveals,
  runLimits,
  standards,
  type Settings,
} from "../model.ts";
import type { MotionSpeed } from "../motionSpeed.ts";
import {
  colorings,
  defaultPrintOptions,
  designs,
  papers,
  textSizes,
  type PrintOptions,
} from "../print/options.ts";
import { strictnessLevels } from "../strictness.ts";
import {
  customizable,
  type CustomColors,
  defaultTheme,
  type ThemeColors,
} from "../theme.ts";
import { themeIds, themes, type Scheme, type ThemeId } from "../themes.ts";

// The settings that follow the user to every browser and to the desktop app. They
// are in the file of the desktop app, in its own form (crates/settings there):
//
//   { "editor": { "font_size": 16 }, "build": { "c_standard": "c23" } }
//
// A value that is missing is the default of the app. What only the web IDE has is
// in the group "web", which the app keeps. This side does the same with everything
// that it doesn't know.
//
// Left out is what fits one screen or one program: zoom, density, the place of the
// terminal, the arguments and whether all files are linked.

export const settingsPath = ".clover-desktop/settings.json";

/** What this browser and GitHub had in common after the last sync. */
export type SettingsSync = {
  repository: number;
  // As text, by the name of the setting.
  known: Record<string, string>;
};

type Group = Record<string, unknown>;
export type SharedSettings = Record<string, unknown>;

type Shared = {
  name: string;
  // Where it is in the file.
  places: string[];
  value: (settings: Settings) => unknown;
  // Undefined if only the app can use what the file says.
  read: (file: SharedSettings, system: Scheme) => Partial<Settings> | undefined;
  write: (file: SharedSettings, settings: Settings) => SharedSettings;
};

const isGroup = (value: unknown): value is Group =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// The order of keys says nothing.
const text = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    isGroup(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );
const same = (a: unknown, b: unknown) => text(a) === text(b);

function get(file: SharedSettings, place: string): unknown {
  const [group, name] = place.split(".");
  const values = file[group];
  return isGroup(values) && Object.hasOwn(values, name)
    ? values[name]
    : undefined;
}

function put(
  file: SharedSettings,
  place: string,
  value: unknown,
  standard: unknown,
): SharedSettings {
  const [group, name] = place.split(".");
  const { [group]: old, ...others } = file;
  const { [name]: _, ...kept } = isGroup(old) ? old : {};
  const values = same(value, standard) ? kept : { ...kept, [name]: value };
  if (!Object.keys(values).length) return others;
  return { ...file, [group]: values };
}

/** A setting with one value in the file. */
function one<T>(
  name: string,
  place: string,
  // The default of the app. Undefined if it isn't the one here: then a missing value
  // says nothing, and every choice is written.
  standard: unknown,
  from: (value: unknown) => T | undefined,
  value: (settings: Settings) => T,
  change: (value: T) => Partial<Settings>,
  to: (value: T) => unknown = (value) => value,
): Shared {
  return {
    name,
    places: [place],
    value,
    read(file) {
      const found = from(get(file, place) ?? standard);
      return found === undefined ? undefined : change(found);
    },
    write: (file, settings) => put(file, place, to(value(settings)), standard),
  };
}

const isOn = (value: unknown) =>
  typeof value === "boolean" ? value : undefined;
const oneOf =
  <T>(known: readonly T[]) =>
  (value: unknown) =>
    known.find((it) => it === value);
// The app allows more numbers than the lists here offer.
const nearest = (known: readonly number[]) => (value: unknown) =>
  typeof value === "number"
    ? known.toSorted((a, b) => Math.abs(a - value) - Math.abs(b - value))[0]
    : undefined;
const steps = ({
  min,
  max,
  step,
}: {
  min: number;
  max: number;
  step: number;
}) => Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);

/** A setting that is the same on both sides. */
const plain = <K extends keyof Settings>(
  name: K,
  place: string,
  from: (value: unknown) => Settings[K] | undefined,
) =>
  one<Settings[K]>(
    name,
    place,
    defaults[name],
    from,
    (settings) => settings[name],
    (value) => ({ [name]: value }) as Partial<Settings>,
  );

// The app has one slow speed less.
const motions: Record<MotionSpeed, string> = {
  "Very slow": "slow",
  Slow: "slow",
  Normal: "normal",
  Fast: "fast",
  Instant: "off",
};
const speeds: Record<string, MotionSpeed> = {
  slow: "Slow",
  normal: "Normal",
  fast: "Fast",
  off: "Instant",
};

const known = oneOf<ThemeId>(themeIds);
const favorites = { light: "light", dark: "gray" } as const;
const favoritePlace = (scheme: Scheme) => `appearance.${scheme}_theme`;
const opposite = (scheme: Scheme): Scheme =>
  scheme === "dark" ? "light" : "dark";

// The app can follow the system with any two themes, and the web IDE only with
// its defaults. So other ones count as chosen here.
const theme: Shared = {
  name: "theme",
  places: [
    "appearance.follow_system",
    "appearance.theme",
    "appearance.light_theme",
    "appearance.dark_theme",
  ],
  value: ({ themeFromSystem, theme, otherTheme }) =>
    themeFromSystem ? "system" : { theme, otherTheme },
  read(file, system) {
    const favorite = (scheme: Scheme) => {
      const id = get(file, favoritePlace(scheme)) ?? favorites[scheme];
      return known(id);
    };
    const fallback = (scheme: Scheme) => {
      const id = favorite(scheme);
      return id && themes[id].scheme === scheme ? id : favorites[scheme];
    };
    if (get(file, "appearance.follow_system") !== false) {
      const [light, dark] = [favorite("light"), favorite("dark")];
      if (!light || !dark) return;
      if (light === favorites.light && dark === favorites.dark) {
        const { themeColors: _, ...choice } = defaultTheme(system);
        return choice;
      }
      return {
        theme: system === "dark" ? dark : light,
        otherTheme: fallback(opposite(system)),
        themeFromSystem: false,
      };
    }
    const chosen = known(get(file, "appearance.theme") ?? favorites.dark);
    if (!chosen) return;
    return {
      theme: chosen,
      otherTheme: fallback(opposite(themes[chosen].scheme)),
      themeFromSystem: false,
    };
  },
  write(file, { themeFromSystem, theme, otherTheme }) {
    const set = (place: string, value: unknown, standard: unknown) => {
      file = put(file, place, value, standard);
    };
    if (themeFromSystem) {
      for (const place of this.places) set(place, undefined, undefined);
      return file;
    }
    set("appearance.follow_system", false, true);
    set("appearance.theme", theme, favorites.dark);
    for (const id of [theme, otherTheme]) {
      const { scheme } = themes[id];
      const place = favoritePlace(scheme);
      const old = get(file, place);
      // Only the app has this one, so nobody replaced it here.
      if (id === otherTheme && old !== undefined && !known(old)) continue;
      set(place, id, favorites[scheme]);
    }
    return file;
  },
};

const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const colorKeys: readonly string[] = customizable.map(({ key }) => key);
const canUse = ([key, color]: [string, unknown]) =>
  colorKeys.includes(key) && isColor(color);
const colorsPlace = "appearance.theme_colors";

function readColors(file: SharedSettings): ThemeColors {
  const all = get(file, colorsPlace);
  const result: ThemeColors = {};
  if (!isGroup(all)) return result;
  for (const id of themeIds) {
    const own = isGroup(all[id]) ? Object.entries(all[id]).filter(canUse) : [];
    if (own.length) result[id] = Object.fromEntries(own) as CustomColors;
  }
  return result;
}

const themeColors: Shared = {
  name: "themeColors",
  places: [colorsPlace],
  value: (settings) =>
    // One that went back to the colors of its theme leaves an empty entry.
    Object.fromEntries(
      Object.entries(settings.themeColors).filter(
        ([, own]) => Object.keys(own).length,
      ),
    ),
  read: (file) => ({ themeColors: readColors(file) }),
  write(file, settings) {
    const old = get(file, colorsPlace);
    const all: Group = isGroup(old) ? { ...old } : {};
    for (const id of themeIds) {
      const before = isGroup(all[id]) ? Object.entries(all[id]) : [];
      const own = {
        ...Object.fromEntries(before.filter((color) => !canUse(color))),
        ...settings.themeColors[id],
      };
      if (Object.keys(own).length) all[id] = own;
      else delete all[id];
    }
    return put(file, colorsPlace, all, {});
  },
};

const print = <K extends keyof PrintOptions>(
  name: K,
  place: string,
  from: (value: unknown) => PrintOptions[K] | undefined,
) =>
  one<PrintOptions[K]>(
    "print." + name,
    "print." + place,
    defaultPrintOptions[name],
    from,
    (settings) => settings.print[name],
    // takeIn joins it with the other choices.
    (value) => ({ print: { [name]: value } as unknown as PrintOptions }),
  );

const all: Shared[] = [
  one(
    "language",
    "appearance.language",
    "",
    (value) => (value === "" ? "auto" : oneOf(languageIds)(value)),
    (settings) => settings.language,
    (language) => ({ language }),
    (language) => (language === "auto" ? "" : language),
  ),
  theme,
  themeColors,
  plain("liquidGlass", "appearance.liquid_glass", isOn),
  // The default of the app is 35 in version 0.1 and 45 later.
  one(
    "glassTransparency",
    "appearance.glass_transparency",
    undefined,
    nearest(steps(glassRange)),
    (settings) => settings.glassTransparency,
    (glassTransparency) => ({ glassTransparency }),
  ),
  one(
    "motionSpeed",
    "appearance.motion",
    "normal",
    (value) =>
      typeof value === "string" && Object.hasOwn(speeds, value)
        ? speeds[value]
        : undefined,
    (settings) => settings.motionSpeed,
    (motionSpeed) => ({ motionSpeed }),
    (speed) => motions[speed],
  ),
  plain("terminalLife", "appearance.ascii_art", isOn),
  one(
    "codeFont",
    "editor.font",
    codeFonts[defaults.codeFont].name,
    (value) => codeFontIds.find((id) => codeFonts[id].name === value),
    (settings) => settings.codeFont,
    (codeFont) => ({ codeFont }),
    (id) => codeFonts[id].name,
  ),
  plain("font", "editor.font_size", nearest(fontSizes)),
  plain("ligatures", "editor.ligatures", isOn),
  plain("indent", "editor.tab_width", nearest(indentations)),
  plain("wrap", "editor.wrap", isOn),
  plain("stickyLines", "editor.sticky_lines", isOn),
  plain("minimap", "editor.minimap", isOn),
  plain("autoComplete", "editor.completion", isOn),
  plain("hoverInfo", "editor.hover_info", isOn),
  plain("liveCheck", "editor.live_problems", isOn),
  plain("vim", "editor.vim", isOn),
  plain("standard", "build.c_standard", oneOf(standards)),
  plain("cppStandard", "build.cpp_standard", oneOf(cppStandards)),
  plain("strictness", "build.strictness", oneOf(strictnessLevels)),
  plain(
    "optimization",
    "build.optimization",
    oneOf(["0", "1", "2", "3", "s"] as const),
  ),
  plain("runChecks", "build.checks", isOn),
  plain("clear", "terminal.clear", isOn),
  print("design", "design", oneOf(designs)),
  print("colors", "colors", oneOf(colorings)),
  print("paper", "paper", oneOf(papers)),
  print("landscape", "landscape", isOn),
  print("textSize", "text_size", nearest(steps(textSizes))),
  print("border", "border", isOn),
  print("lineNumbers", "line_numbers", isOn),
  print("fileNames", "file_names", isOn),
  print("header", "header", isOn),
  print("pageNumbers", "page_numbers", isOn),
  print("titlePage", "title_page", isOn),
  print("contents", "contents", isOn),
  print("newPages", "new_pages", isOn),
  print("author", "author", (value) =>
    typeof value === "string" ? value : undefined,
  ),
  ...(["transparency", "size"] as const).map((name) =>
    one(
      "minimapLook." + name,
      name === "size" ? "web.minimap_size" : "editor.minimap_transparency",
      defaults.minimapLook[name],
      nearest(steps(minimapRanges[name])),
      (settings) => settings.minimapLook[name],
      (value) => ({
        minimapLook: { [name]: value } as Settings["minimapLook"],
      }),
    ),
  ),
  // The app only shows them while someone writes a call, or never.
  plain("parameterHelp", "web.parameter_help", oneOf(parameterHelps)),
  plain("inlineErrors", "web.inline_errors", isOn),
  plain("reveal", "web.open_terminal", oneOf(reveals)),
  plain("limit", "web.run_limit", oneOf(runLimits)),
];

/** Nothing if someone made a mistake in the file. Then it stays as it is. */
export function parseSettings(source: string): SharedSettings | undefined {
  try {
    const file: unknown = JSON.parse(source);
    return isGroup(file) ? file : undefined;
  } catch {
    return undefined;
  }
}

export const settingsText = (file: SharedSettings) =>
  JSON.stringify(file, null, 2) + "\n";

const knownIn = ({ settingsSync }: Settings, repository: number) =>
  settingsSync && settingsSync.repository === repository
    ? settingsSync.known
    : {};

// A default that nobody chose is not worth sending.
const isNews = (it: Shared, settings: Settings, known: SettingsSync["known"]) =>
  text(it.value(settings)) !==
  (Object.hasOwn(known, it.name) ? known[it.name] : text(it.value(defaults)));

/**
 * Brings what changed elsewhere here. What was changed here stays, because someone
 * just did it, and is sent by `putIn`. In a browser that never synced, what is on
 * GitHub wins. Without a file there, nothing changes.
 */
export function takeIn(
  settings: Settings,
  file: SharedSettings | undefined,
  repository: number,
  system: Scheme,
): Settings {
  const before = file ? knownIn(settings, repository) : {};
  const known = { ...before };
  let next = settings;
  for (const it of all) {
    const isNew = !Object.hasOwn(before, it.name);
    // Also when both sides only write the same value in different ways.
    if (!same(it.write(file ?? {}, next), file ?? {})) {
      const isElsewhere = it.places.some(
        (place) => get(file ?? {}, place) !== undefined,
      );
      if (isNew ? !isElsewhere : isNews(it, next, before)) continue;
      const change = it.read(file ?? {}, system);
      next = {
        ...next,
        ...change,
        ...(change?.print && { print: { ...next.print, ...change.print } }),
        ...(change?.minimapLook && {
          minimapLook: { ...next.minimapLook, ...change.minimapLook },
        }),
      };
    }
    known[it.name] = text(it.value(next));
  }
  const settingsSync = { repository, known };
  // Another object would look like a change, and start the next sync.
  if (sameSettings(next, settings) && same(settings.settingsSync, settingsSync))
    return settings;
  return { ...next, settingsSync };
}

/** The file with what was changed here since the last sync. */
export function putIn(
  settings: Settings,
  file: SharedSettings,
  repository: number,
): SharedSettings {
  const known = knownIn(settings, repository);
  return all
    .filter((it) => isNews(it, settings, known))
    .reduce((next, it) => it.write(next, settings), file);
}

/** Notes that GitHub now has what `sent` says. `settings` can be newer. */
export const settled = (
  settings: Settings,
  sent: Settings,
  repository: number,
): Settings => ({
  ...settings,
  settingsSync: {
    repository,
    known: Object.fromEntries(all.map((it) => [it.name, text(it.value(sent))])),
  },
});

/** Whether anything but the notes about the last sync differs. */
export const sameSettings = (a: Settings, b: Settings) =>
  same(
    all.map((it) => it.value(a)),
    all.map((it) => it.value(b)),
  );
