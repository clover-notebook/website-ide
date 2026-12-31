import { frequencyOf, noteFrom, type Note, type Score } from "./score.ts";

// Plays a score with the synthesizer of the browser. Notes are handed over a
// little in advance, because the page can't be on time for each.

const ahead = 0.2;
const waves: OscillatorType[] = ["triangle", "sine", "square", "sawtooth"];
// Sharp waves are louder for the ear.
const volumes = [0.5, 0.6, 0.13, 0.12];

function pluck(
  context: BaseAudioContext,
  goal: AudioNode,
  note: Note,
  at: number,
  step: number,
) {
  const { fn, place, length } = note;
  const kind = place === 0 ? 1 : fn % waves.length;
  const seconds = Math.min(3, Math.max(0.16, length * step));
  const sound = context.createOscillator();
  const filter = context.createBiquadFilter();
  const volume = context.createGain();
  sound.type = waves[kind];
  sound.frequency.value = frequencyOf(place);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(frequencyOf(place) * 6, at);
  filter.frequency.exponentialRampToValueAtTime(
    frequencyOf(place) * 1.5,
    at + seconds,
  );
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(volumes[kind], at + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.001, at + seconds + 0.12);
  sound.connect(filter).connect(volume).connect(goal);
  sound.start(at);
  sound.stop(at + seconds + 0.15);
}

/** What all notes go through: an echo, and a limit for loud moments. */
function room(context: BaseAudioContext) {
  const entry = context.createGain();
  const echo = context.createDelay(1);
  const back = context.createGain();
  const wet = context.createGain();
  const limit = context.createDynamicsCompressor();
  entry.gain.value = 0.55;
  echo.delayTime.value = 0.27;
  back.gain.value = 0.32;
  wet.gain.value = 0.3;
  entry.connect(limit);
  entry.connect(echo).connect(back).connect(echo);
  echo.connect(wet).connect(limit);
  limit.connect(context.destination);
  return entry;
}

export class MusicPlayer {
  private context?: AudioContext;
  private entry?: GainNode;
  private timer?: number;
  private score: Score;
  private next = 0;
  // The moment of the score that `since` of the context's clock was.
  private from = 0;
  private since = 0;
  /** Calls in a second. */
  pace = 7;
  /** Functions that stay silent. */
  muted = new Set<number>();
  playing = false;

  constructor(score: Score) {
    this.score = score;
  }
  /** Where the music is, in calls. */
  get time() {
    if (!this.playing) return this.from;
    const passed = this.context!.currentTime - this.since;
    return this.from + Math.max(0, passed) * this.pace;
  }
  get ended() {
    return this.time >= this.score.length + 2;
  }

  // Browsers only allow sound after a click, so nothing is made before.
  play() {
    this.context ??= new AudioContext();
    void this.context.resume();
    if (this.from >= this.score.length) this.from = 0;
    this.playing = true;
    this.begin();
  }
  pause() {
    this.from = this.time;
    this.playing = false;
    this.silence();
  }
  seek(time: number) {
    this.from = Math.min(this.score.length, Math.max(0, time));
    if (this.playing) this.begin();
  }
  setPace(pace: number) {
    this.from = this.time;
    this.pace = pace;
    if (this.playing) this.begin();
  }
  close() {
    this.playing = false;
    clearInterval(this.timer);
    void this.context?.close();
  }

  private silence() {
    clearInterval(this.timer);
    const { context, entry } = this;
    if (!context || !entry) return;
    // Cut off softly, or it clicks.
    entry.gain.setTargetAtTime(0, context.currentTime, 0.02);
    setTimeout(() => entry.disconnect(), 200);
    this.entry = undefined;
  }
  private begin() {
    this.silence();
    this.entry = room(this.context!);
    this.since = this.context!.currentTime + 0.06;
    this.next = noteFrom(this.score, this.from);
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 50) as unknown as number;
  }
  private schedule() {
    const { notes } = this.score;
    const until = this.context!.currentTime + ahead;
    for (; this.next < notes.length; this.next++) {
      const note = notes[this.next];
      const at = this.since + (note.start - this.from) / this.pace;
      if (at > until) break;
      if (!this.muted.has(note.fn))
        pluck(this.context!, this.entry!, note, at, 1 / this.pace);
    }
  }
}

/** The whole piece as a sound of its own. */
export async function renderMusic(
  score: Score,
  pace: number,
  muted: Set<number>,
) {
  // Enough for these notes, and a long piece stays small.
  const rate = 24000;
  const seconds = score.length / pace + 3;
  const context = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
  const entry = room(context);
  for (const note of score.notes)
    if (!muted.has(note.fn))
      pluck(context, entry, note, note.start / pace, 1 / pace);
  return context.startRendering();
}
