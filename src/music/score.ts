import type { Call } from "./calls.ts";

// Turns the calls of a program into notes. Every function has a place on a
// scale without half steps, on which nothing sounds wrong together, and each
// call inside of another is one step higher.

export type Voice = {
  name: string;
  line: number;
  /** Where on the scale it begins. */
  place: number;
  calls: number;
};
export type Note = Call & { place: number };
export type Score = {
  voices: Voice[];
  notes: Note[];
  /** In calls. */
  length: number;
};

const scale = [0, 2, 4, 7, 9];
const octaves = 5;
export const places = scale.length * octaves;
/** The note of a place, counted in half steps like the keys of a piano. */
export const keyOf = (place: number) =>
  45 + 12 * Math.floor(place / scale.length) + scale[place % scale.length];
export const frequencyOf = (place: number) =>
  440 * 2 ** ((keyOf(place) - 69) / 12);

export function scoreOf(
  calls: Call[],
  sites: { fn: string; line: number }[],
): Score {
  let next = 0;
  const voices = sites.map(({ fn, line }): Voice => {
    // The first function is the ground on which the others stand.
    const place = fn === "main" ? 0 : 4 + ((next++ * 3) % 11);
    return { name: fn, line, place, calls: 0 };
  });
  const notes = calls.map((call): Note => {
    const voice = voices[call.fn];
    voice.calls++;
    if (voice.name === "main") return { ...call, place: 0 };
    // A deep recursion goes up to the top and starts again an octave lower.
    const high = voice.place + Math.max(0, call.depth - 1);
    const place =
      high < places
        ? high
        : places - scale.length + ((high - places) % scale.length);
    return { ...call, place };
  });
  return { voices, notes, length: calls.length };
}

/** The first note from this moment on. */
export function noteFrom({ notes }: Score, time: number) {
  // There is one for each step, in their order.
  return Math.min(notes.length, Math.max(0, Math.ceil(time)));
}

/** Everything that sounds at a moment: each call waits for the ones inside. */
export function soundingAt({ notes }: Score, time: number) {
  const found: Note[] = [];
  let i = Math.min(notes.length - 1, Math.floor(time));
  let depth = Infinity;
  for (; i >= 0 && depth > 0; i--) {
    const note = notes[i];
    if (note.depth < depth && note.start + note.length > time) {
      found.unshift(note);
      depth = note.depth;
    }
  }
  return found;
}
