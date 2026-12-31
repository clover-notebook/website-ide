import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { Download, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { formatNumber, plural, t } from "../../i18n/translate";
import { createGrid, type Grid } from "../../loading/grid";
import { createPainter } from "../../loading/painter";
import type { Doc, Workspace } from "../../model";
import { argv } from "../../model";
import { mostCalls } from "../../music/calls";
import { drawRoll, keysWidth, stepWidth, toneOf } from "../../music/draw";
import { listen } from "../../music/listen";
import { MusicPlayer, renderMusic } from "../../music/player";
import { soundingAt, type Score } from "../../music/score";
import { basename } from "../../paths";
import { encodeWav } from "../../runtime/encodeMedia";
import type { Runner } from "../../runtime/useRunner";
import { download, FileIcon, Modal } from "../common";
import { motionTime, reducedMotion } from "../motion";
import { interfaceScale } from "../scale";
import { ThemePalette } from "../useTheme";
import "./music.css";

const cellWidth = 7;
const proportion = 1.9;

function Roll({
  score,
  player,
  marked,
  tell,
}: {
  score: Score;
  player: MusicPlayer;
  marked?: number;
  /** Hears which functions run at the moment. */
  tell: (functions: Set<number>, time: number) => void;
}) {
  const { bg, fg, accent } = useContext(ThemePalette);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ marked, tell });
  latest.current = { marked, tell };
  const cell = useRef(cellWidth);
  const held = useRef<{ x: number; time: number } | undefined>(undefined);

  useLayoutEffect(() => {
    const node = area.current!;
    let grid: Grid | undefined;
    let show: (grid: Grid) => void;
    let request = 0;
    function paint() {
      if (!grid) return;
      const { time, muted, playing } = player;
      drawRoll(grid, score, {
        time,
        muted,
        still: !playing || !motionTime(1) || reducedMotion.matches,
        marked: latest.current.marked,
      });
      show(grid);
      latest.current.tell(
        new Set(playing ? soundingAt(score, time).map(({ fn }) => fn) : []),
        time,
      );
    }
    function move() {
      request = requestAnimationFrame(move);
      paint();
    }
    function resize() {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const wide = cellWidth * interfaceScale(node);
      // Whole pixels keep the characters sharp.
      const size = {
        width: Math.max(1, Math.round(wide * scale)) / scale,
        height: Math.max(1, Math.round(wide * proportion * scale)) / scale,
      };
      const columns = Math.ceil(node.clientWidth / size.width);
      const rows = Math.floor(node.clientHeight / size.height);
      if (columns <= keysWidth || rows < 1) return;
      cell.current = size.width;
      grid = createGrid(columns, rows, size.height / size.width);
      show = createPainter(
        canvas.current!,
        glow.current!,
        grid,
        { bg, fg, accent, motion: 1 },
        scale,
        size,
      );
      paint();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    request = requestAnimationFrame(move);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
    };
  }, [bg, fg, accent, score, player]);

  function drag(event: PointerEvent) {
    if (!held.current) return;
    const way = (event.clientX - held.current.x) / cell.current / stepWidth;
    player.seek(held.current.time - way);
  }
  return (
    <div
      className="music-roll"
      ref={area}
      dir="ltr"
      onPointerDown={(event) => {
        if (event.button) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        held.current = { x: event.clientX, time: player.time };
      }}
      onPointerMove={drag}
      onPointerUp={() => (held.current = undefined)}
      onPointerCancel={() => (held.current = undefined)}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <canvas ref={glow} aria-hidden="true" />
    </div>
  );
}

// In the order of grid.ts.
const colors = ["accent", "fg", "gold", "rose", "sky", "violet"];

/** A program as music: each of its functions plays a note when it is called. */
export default function Music({
  file,
  workspace,
  args,
  build,
  close,
}: {
  file: Doc;
  workspace: Workspace;
  args: string;
  build: Runner["buildAlone"];
  close: () => void;
}) {
  const [score, setScore] = useState<Score>();
  const [player, setPlayer] = useState<MusicPlayer>();
  const [problem, setProblem] = useState("");
  const [playing, setPlaying] = useState(false);
  const [pace, setPace] = useState(7);
  const [muted, setMuted] = useState(new Set<number>());
  const [marked, mark] = useState<number>();
  const [saving, setSaving] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let created: MusicPlayer | undefined;
    const { result, stop } = listen(file, workspace, argv(args), build);
    result.then(
      (score) => {
        if (!score.notes.length)
          return setProblem(t("No function was called."));
        created = new MusicPlayer(score);
        setScore(score);
        setPlayer(created);
      },
      (error) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      stop();
      created?.close();
    };
  }, []);

  function toggle() {
    if (!player) return;
    if (playing) player.pause();
    else player.play();
    setPlaying(!playing);
  }
  function silence(fn: number) {
    const next = new Set(muted);
    if (!next.delete(fn)) next.add(fn);
    player!.muted = next;
    setMuted(next);
  }
  // Every picture, so without React.
  function tell(functions: Set<number>, time: number) {
    for (const button of list.current?.children ?? [])
      button.classList.toggle(
        "sounds",
        functions.has(Number((button as HTMLElement).dataset.fn)),
      );
    if (line.current) line.current.value = String(time);
    if (player?.playing && player.ended) {
      player.pause();
      setPlaying(false);
    }
  }
  async function save() {
    setSaving(true);
    const sound = await renderMusic(score!, pace, muted);
    setSaving(false);
    download(
      basename(file.name).replace(/\.[^.]+$/, "") + ".wav",
      new Blob(
        [encodeWav(sound.getChannelData(0), 1, sound.sampleRate).slice()],
        { type: "audio/wav" },
      ),
    );
  }
  return (
    <Modal
      wide
      title={t("Hear your program")}
      close={close}
      tools={
        <span className="music-file">
          <FileIcon name={file.name} />
          {basename(file.name)}
        </span>
      }
    >
      <div className="music">
        {score && player ? (
          <Roll score={score} player={player} marked={marked} tell={tell} />
        ) : (
          <div className="music-roll">
            <p role={problem ? "alert" : "status"}>
              {problem || t("Listening to your program…")}
            </p>
          </div>
        )}
        {score && (
          <>
            <input
              ref={line}
              className="music-line"
              type="range"
              dir="ltr"
              min={0}
              max={score.length}
              step="any"
              defaultValue={0}
              aria-label={t("Place in the music")}
              onChange={(event) => player!.seek(Number(event.target.value))}
            />
            <div className="music-functions" ref={list}>
              {score.voices.map(({ name, calls }, fn) =>
                calls ? (
                  <button
                    key={fn}
                    data-fn={fn}
                    aria-pressed={!muted.has(fn)}
                    title={muted.has(fn) ? t("Let it play") : t("Leave it out")}
                    style={
                      {
                        "--tone": `var(--${colors[toneOf(score, fn)]})`,
                      } as React.CSSProperties
                    }
                    onClick={() => silence(fn)}
                    onPointerEnter={(event) =>
                      event.pointerType === "mouse" && mark(fn)
                    }
                    onPointerLeave={() => mark(undefined)}
                  >
                    {muted.has(fn) ? <VolumeX /> : <Volume2 />}
                    <bdi>{name}</bdi>
                    <small>{formatNumber(calls)}</small>
                  </button>
                ) : null,
              )}
            </div>
          </>
        )}
        <div className="music-bar">
          <button
            className="primary"
            data-focus
            disabled={!player}
            onClick={toggle}
          >
            {playing ? <Pause /> : <Play />}
            {playing ? t("Pause") : t("Play")}
          </button>
          <label>
            {t("Speed")}
            <input
              type="range"
              min={2}
              max={30}
              value={pace}
              onChange={(event) => {
                const next = Number(event.target.value);
                setPace(next);
                player?.setPace(next);
              }}
            />
          </label>
          <span>
            {score &&
              (score.length >= mostCalls
                ? t("The first {count} calls", {
                    count: formatNumber(mostCalls),
                  })
                : plural(score.length, "{count} call", "{count} calls"))}
          </span>
          <button disabled={!score || saving} onClick={() => void save()}>
            <Download />
            {t("Save as sound")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
