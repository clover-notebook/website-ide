import { languageOf } from "../language.ts";
import type { Doc } from "../model.ts";
import { declarationsIn } from "./declarations.ts";
import { partsOf, reached } from "./hoverInfo.ts";

// Longer files are rare, and reading all of one would be felt while typing.
const longest = 200_000;

/**
 * The source without the word that is being written. Otherwise a new word above
 * `printf("Hi");` reads as its type, and printf as a function of the project.
 */
export function withoutWord(source: string, from: number) {
  const length = /^\w*/.exec(source.slice(from))![0].length;
  if (!length) return source;
  return (
    source.slice(0, from) + "0".padEnd(length) + source.slice(from + length)
  );
}

/**
 * The names that a file or notebook and the headers of the project that it
 * reaches declare, as opposed to those of a library or the language. `live` is
 * the current text of the file or cell `id`.
 */
export function ownNames(file: Doc, files: Doc[], id: string, live: string) {
  const cpp = languageOf(file, files) === "c++";
  const names = new Set<string>();
  for (const part of reached(file, files).flatMap(partsOf)) {
    const source = part.id === id ? live : part.source;
    for (const { name, kind } of declarationsIn(source.slice(0, longest), cpp))
      // Only a class in C++ can use its members by their name alone.
      if (cpp || kind !== "field") names.add(name);
  }
  return names;
}

/** Whether a word of a name begins with what was typed: "co" in list_count. */
export function startsWord(name: string, typed: string) {
  const wanted = typed.toLowerCase();
  if (name.toLowerCase().startsWith(wanted)) return true;
  for (const { index } of name.matchAll(
    /(?<=_)[^_]|(?<=[a-z\d])[A-Z]|(?<=[A-Z])[A-Z](?=[a-z])/g,
  ))
    if (name.slice(index).toLowerCase().startsWith(wanted)) return true;
  return false;
}
