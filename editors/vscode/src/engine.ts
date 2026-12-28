import type { Language } from "../../../src/language";
import type { Problem } from "../../../src/notebook";
import type { Controls, Event, Trace } from "../../../src/runtime/protocol";
import type { Project } from "./project";
import type { NotebookSettings } from "./settings";

/** A notebook as one program, ready to be built. */
export type Job = {
  // Its path in the project.
  name: string;
  language: Language;
  code: string;
  project: Project;
  settings: NotebookSettings;
};
export type Built = { program?: Program; text: string; problems: Problem[] };
export type Run = {
  // How many steps the program has, and what the first of them were told when
  // they ran for the first time. Those show nothing again.
  count: number;
  previous: Trace[];
  // Each run starts from the top, so nothing has to be remembered of it.
  ordered: boolean;
  // C++ objects live on for the next cell.
  livesOn: boolean;
  send: (event: Event) => void;
  // A line, or null at the end of the input.
  ask: () => Promise<string | null>;
  /** What is pressed in the window of a program, for its next picture. */
  controls: () => Controls;
  signal: AbortSignal;
};
export type Program = {
  /** Ends after it sent "exit" or "failed", or when it was stopped. */
  run: (run: Run) => Promise<void>;
};

/** Something that can run notebooks: an installed compiler or the built-in one. */
export interface Engine {
  build(job: Job, signal: AbortSignal): Promise<Built>;
  /** The mistakes in it, without building. Nothing if that isn't known now. */
  check(job: Job, signal: AbortSignal): Promise<Problem[] | undefined>;
  dispose(): void;
}
