// The small tools that belong to every shell. Each gets its words and a text
// and gives a text back, so that they work without a page.

export type Tool = {
  /** How it is used, for help. */
  usage: string;
  run: (args: string[], place: Place) => string;
};
export type Place = {
  /** What comes through a pipe or from a file. */
  input: string;
  /** The text of a file, or throws. */
  read: (path: string) => string;
  /** The paths of all files, sorted. */
  files: () => string[];
  /** The size of one, in bytes. */
  size: (path: string) => number;
};
export class ToolError extends Error {}

/** Letters after a dash, and the words that are left. `-n 5` has a value. */
function options(args: string[], known: string, withValue = "") {
  const given = new Map<string, string>();
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const word = args[i];
    if (word === "--") {
      rest.push(...args.slice(i + 1));
      break;
    }
    if (!/^-./.test(word)) {
      rest.push(word);
      continue;
    }
    // head -5
    if (withValue.includes("n") && /^-\d+$/.test(word)) {
      given.set("n", word.slice(1));
      continue;
    }
    for (let j = 1; j < word.length; j++) {
      const letter = word[j];
      if (withValue.includes(letter)) {
        given.set(letter, word.slice(j + 1) || (args[++i] ?? ""));
        break;
      }
      if (!known.includes(letter)) throw new ToolError(`-${letter}?`);
      given.set(letter, "");
    }
  }
  return { given, rest };
}
const linesOf = (text: string) => {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
};
const joined = (lines: string[]) =>
  lines.length ? lines.join("\n") + "\n" : "";
const textOf = (files: string[], { input, read }: Place) =>
  files.length
    ? files.map((path) => (path === "-" ? input : read(path))).join("")
    : input;
const count = (given: Map<string, string>, usual: number) => {
  if (!given.has("n")) return usual;
  const number = Number(given.get("n"));
  if (!Number.isInteger(number) || number < 0) throw new ToolError("-n?");
  return number;
};
const widthOf = (text: string) => [...text].length;

/** Everything directly inside of a folder. Folders end with a slash. */
export function inFolder(files: string[], folder: string) {
  const before = folder ? folder.replace(/\/*$/, "/") : "";
  const names = new Set<string>();
  for (const path of files)
    if (path.startsWith(before)) {
      const rest = path.slice(before.length);
      const slash = rest.indexOf("/");
      names.add(slash < 0 ? rest : rest.slice(0, slash + 1));
    }
  return [...names];
}

/** A path as it is in the workspace, without ./ and ../ */
export function cleanPath(path: string) {
  const parts: string[] = [];
  for (const part of path.split("/"))
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  return parts.join("/");
}

function ls(args: string[], place: Place) {
  const { given, rest } = options(args, "l1a");
  const files = place.files();
  const list = (path: string) => {
    const clean = cleanPath(path);
    if (files.includes(clean)) return [clean];
    const names = inFolder(files, clean);
    if (!names.length && clean) place.read(clean);
    return names;
  };
  const long = (folder: string, names: string[]) =>
    names.map((name) => {
      const path = cleanPath(files.includes(name) ? name : folder + "/" + name);
      const size = name.endsWith("/") ? "-" : String(place.size(path));
      return `${size.padStart(8)}  ${name}`;
    });
  const folders = rest.length ? rest : [""];
  return folders
    .map((folder) => {
      const names = list(folder);
      const title =
        folders.length > 1 && !files.includes(cleanPath(folder))
          ? folder + ":\n"
          : "";
      return title + joined(given.has("l") ? long(folder, names) : names);
    })
    .join("");
}

function tree(args: string[], place: Place) {
  const files = place.files();
  const lines = [args[0] ?? "."];
  const visit = (folder: string, before: string) => {
    const names = inFolder(files, folder);
    names.forEach((name, i) => {
      const last = i === names.length - 1;
      lines.push(before + (last ? "`-- " : "|-- ") + name);
      if (name.endsWith("/"))
        visit(
          cleanPath(folder + "/" + name),
          before + (last ? "    " : "|   "),
        );
    });
  };
  visit(cleanPath(args[0] ?? ""), "");
  return joined(lines);
}

function grep(args: string[], place: Place) {
  const { given, rest } = options(args, "invc");
  const [wanted, ...files] = rest;
  if (wanted === undefined) throw new ToolError(tools.grep.usage);
  let pattern: RegExp;
  try {
    pattern = RegExp(wanted, given.has("i") ? "i" : "");
  } catch {
    // Something such as "f(" is meant as it is.
    pattern = RegExp(
      wanted.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"),
      given.has("i") ? "i" : "",
    );
  }
  const found: string[] = [];
  for (const file of files.length ? files : ["-"]) {
    const name = files.length > 1 ? file + ":" : "";
    const lines = linesOf(textOf([file], place));
    let number = 0;
    lines.forEach((line, i) => {
      if (pattern.test(line) === given.has("v")) return;
      number++;
      if (!given.has("c"))
        found.push(name + (given.has("n") ? `${i + 1}:` : "") + line);
    });
    if (given.has("c")) found.push(name + number);
  }
  return joined(found);
}

function sort(args: string[], place: Place) {
  const { given, rest } = options(args, "nru");
  const lines = linesOf(textOf(rest, place));
  const number = (line: string) => parseFloat(line) || 0;
  const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  lines.sort((a, b) =>
    given.has("n") ? number(a) - number(b) || byText(a, b) : byText(a, b),
  );
  if (given.has("r")) lines.reverse();
  return joined(given.has("u") ? [...new Set(lines)] : lines);
}

function uniq(args: string[], place: Place) {
  const { given, rest } = options(args, "c");
  const groups: { line: string; count: number }[] = [];
  for (const line of linesOf(textOf(rest, place)))
    if (groups.at(-1)?.line === line) groups.at(-1)!.count++;
    else groups.push({ line, count: 1 });
  return joined(
    groups.map(({ line, count }) =>
      given.has("c") ? `${String(count).padStart(7)} ${line}` : line,
    ),
  );
}

function wc(args: string[], place: Place) {
  const { given, rest } = options(args, "lwc");
  const shown = given.size ? [...given.keys()] : ["l", "w", "c"];
  const measure = (text: string) => ({
    l: text.split("\n").length - 1,
    w: text.split(/\s+/).filter(Boolean).length,
    c: new TextEncoder().encode(text).length,
  });
  const row = (sizes: ReturnType<typeof measure>, name = "") =>
    (["l", "w", "c"] as const)
      .filter((key) => shown.includes(key))
      .map((key) => String(sizes[key]).padStart(7))
      .join("") + (name && " " + name);
  if (!rest.length) return row(measure(place.input)) + "\n";
  const all = rest.map((path) => measure(place.read(path)));
  const rows = all.map((sizes, i) => row(sizes, rest[i]));
  if (all.length > 1)
    rows.push(
      row(
        all.reduce((a, b) => ({ l: a.l + b.l, w: a.w + b.w, c: a.c + b.c })),
        "total",
      ),
    );
  return joined(rows);
}

/** A cat that says what it is told. */
export function say(text: string) {
  const lines: string[] = [];
  for (const line of linesOf(text)) {
    let rest = line.replaceAll("\t", "    ");
    do {
      const letters = [...rest];
      let end = letters.length > 50 ? letters.lastIndexOf(" ", 50) : 50;
      if (end <= 0) end = 50;
      lines.push(letters.slice(0, end).join(""));
      rest = letters.slice(end).join("").trimStart();
    } while (rest);
  }
  if (!lines.length) lines.push("Meow.");
  const wide = Math.max(...lines.map(widthOf));
  return joined([
    " " + "_".repeat(wide + 2),
    ...lines.map((line) => `| ${line}${" ".repeat(wide - widthOf(line))} |`),
    " " + "-".repeat(wide + 2),
    "    \\",
    "     \\  /\\_/\\",
    "       ( o.o )",
    "        > ^ <",
  ]);
}

function seq(args: string[]) {
  const numbers = args.map(Number);
  if (!args.length || args.length > 3 || numbers.some(Number.isNaN))
    throw new ToolError(tools.seq.usage);
  const [from, step, to] =
    numbers.length === 1
      ? [1, 1, numbers[0]]
      : numbers.length === 2
        ? [numbers[0], 1, numbers[1]]
        : numbers;
  const length = Math.floor((to - from) / step + 1e-9) + 1;
  if (!step || length > 1e6) throw new ToolError(tools.seq.usage);
  return joined(
    Array.from({ length: Math.max(0, length) }, (_, i) =>
      String(+(from + i * step).toFixed(10)),
    ),
  );
}

export const tools: Record<string, Tool> = {
  cat: {
    usage: "cat [-n] file…",
    run(args, place) {
      const { given, rest } = options(args, "n");
      const text = textOf(rest, place);
      return given.has("n")
        ? joined(
            linesOf(text).map(
              (line, i) => `${String(i + 1).padStart(6)}  ${line}`,
            ),
          )
        : text;
    },
  },
  echo: {
    usage: "echo [-n] text…",
    run: (args) =>
      args[0] === "-n" ? args.slice(1).join(" ") : args.join(" ") + "\n",
  },
  grep: { usage: "grep [-i] [-n] [-v] [-c] pattern [file…]", run: grep },
  head: {
    usage: "head [-n 10] [file…]",
    run(args, place) {
      const { given, rest } = options(args, "", "n");
      return joined(linesOf(textOf(rest, place)).slice(0, count(given, 10)));
    },
  },
  ls: { usage: "ls [-l] [folder…]", run: ls },
  say: {
    usage: "say [text…]",
    run: (args, { input }) => say(args.length ? args.join(" ") : input),
  },
  seq: { usage: "seq [from] [step] to", run: seq },
  sort: { usage: "sort [-n] [-r] [-u] [file…]", run: sort },
  tail: {
    usage: "tail [-n 10] [file…]",
    run(args, place) {
      const { given, rest } = options(args, "", "n");
      const lines = linesOf(textOf(rest, place));
      return joined(lines.slice(Math.max(0, lines.length - count(given, 10))));
    },
  },
  tree: { usage: "tree [folder]", run: tree },
  uniq: { usage: "uniq [-c] [file…]", run: uniq },
  wc: { usage: "wc [-l] [-w] [-c] [file…]", run: wc },
};
/** Those that wait for the keyboard when nothing else gives them a text. */
export const readers = ["cat", "grep", "head", "sort", "tail", "uniq", "wc"];
