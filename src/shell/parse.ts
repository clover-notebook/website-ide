// Reads a line of the shell: programs, what connects them and where their input
// comes from. The rules are those of every Unix shell, for the parts we have.

export type Word = {
  text: string;
  /** `text` as a pattern, where * and ? were written outside of quotes. */
  pattern?: RegExp;
};
export type Command = {
  words: Word[];
  input?: Word;
  output?: Word;
  /** Adds to the end of the file instead of replacing it. */
  append?: boolean;
  /** What it says about mistakes goes with the output. */
  merged?: boolean;
};
export type Step = {
  /** After && only if the last one worked, after || only if it did not. */
  when: "always" | "worked" | "failed";
  commands: Command[];
};
/** A sign that can't be where it is, or that we don't have. */
export class ShellSyntaxError extends Error {
  sign: string;
  constructor(sign: string) {
    super(sign);
    this.sign = sign;
  }
}

type Token = { word: Word } | { sign: string };
const signs = ["2>&1", "&&", "||", ">>", "|", ";", "<", ">", "&"];
const escaped = (letter: string) =>
  letter.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

function tokens(line: string): Token[] {
  const found: Token[] = [];
  let text = "";
  let pattern = "";
  let special = false;
  let active = false;
  const finish = () => {
    if (active)
      found.push({
        word: special ? { text, pattern: RegExp(`^${pattern}$`) } : { text },
      });
    text = pattern = "";
    special = active = false;
  };
  const add = (letter: string) => {
    text += letter;
    pattern += escaped(letter);
    active = true;
  };
  for (let i = 0; i < line.length; i++) {
    const letter = line[i];
    if (letter === "'" || letter === '"') {
      active = true;
      for (i++; line[i] !== letter; i++) {
        if (i >= line.length) throw new ShellSyntaxError(letter);
        if (letter === '"' && line[i] === "\\" && /["\\]/.test(line[i + 1]))
          i++;
        add(line[i]);
      }
    } else if (letter === "\\" && i + 1 < line.length) add(line[++i]);
    else if (/\s/.test(letter)) finish();
    else if (letter === "#" && !active) break;
    else {
      const sign = signs.find(
        // The 2 of 2>&1 belongs to a name such as list2.
        (sign) => line.startsWith(sign, i) && !(sign === "2>&1" && active),
      );
      if (sign) {
        finish();
        found.push({ sign });
        i += sign.length - 1;
      } else if (letter === "*" || letter === "?") {
        text += letter;
        // A star stays inside of one folder.
        pattern += letter === "*" ? "[^/]*" : "[^/]";
        special = active = true;
      } else add(letter);
    }
  }
  finish();
  return found;
}

export function parseLine(line: string): Step[] {
  const steps: Step[] = [];
  let when: Step["when"] = "always";
  let command: Command = { words: [] };
  let commands: Command[] = [];
  const all = tokens(line);
  const endCommand = (sign: string) => {
    if (!command.words.length) throw new ShellSyntaxError(sign);
    commands.push(command);
    command = { words: [] };
  };
  const endStep = (sign: string) => {
    endCommand(sign);
    steps.push({ when, commands });
    commands = [];
  };
  for (let i = 0; i < all.length; i++) {
    const token = all[i];
    if ("word" in token) {
      command.words.push(token.word);
      continue;
    }
    const { sign } = token;
    if (sign === "|") endCommand(sign);
    else if (sign === "2>&1") command.merged = true;
    else if (sign === "<" || sign === ">" || sign === ">>") {
      const next = all[++i];
      if (!next || !("word" in next)) throw new ShellSyntaxError(sign);
      if (sign === "<") command.input = next.word;
      else {
        command.output = next.word;
        command.append = sign === ">>";
      }
    } else if (sign === "&") throw new ShellSyntaxError(sign);
    else {
      endStep(sign);
      when = sign === "&&" ? "worked" : sign === "||" ? "failed" : "always";
    }
  }
  if (command.words.length) endStep("");
  // A line can end with ; but not with | or &&.
  else if (
    commands.length ||
    when !== "always" ||
    command.input ||
    command.output
  )
    throw new ShellSyntaxError("|");
  return steps;
}
