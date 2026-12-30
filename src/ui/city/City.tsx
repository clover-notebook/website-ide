import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ArrowRight } from "lucide-react";
import { drawCity, groundRows, mostFloors, type View } from "../../city/draw";
import { launch, lifetime, moveCat, roofAt } from "../../city/life";
import { placeAt, planCity, step, type Place } from "../../city/plan";
import { plural, t } from "../../i18n/translate";
import { createGrid, type Grid } from "../../loading/grid";
import { clamp } from "../../loading/math";
import { createPainter } from "../../loading/painter";
import type { Doc } from "../../model";
import { basename } from "../../paths";
import { useNames } from "../../workbench/useNames";
import { FileIcon, Modal } from "../common";
import { motionTime, reducedMotion } from "../motion";
import { interfaceScale } from "../scale";
import { ThemePalette } from "../useTheme";
import "./city.css";

const cellWidth = 7;
const proportion = 1.9;
const frameTime = 1000 / 30;

type Size = { columns: number; rows: number };
export type Destination = { doc: Doc; cell?: string; line?: number };

/** The project as a town at night: a house for each file, a lit window for each function. */
export default function City({
  files,
  active,
  broken,
  open,
  close,
}: {
  files: Doc[];
  active?: string;
  /** Files with errors. */
  broken: Set<string>;
  open: (place: Destination) => void;
  close: () => void;
}) {
  const { bg, fg, accent } = useContext(ThemePalette);
  const { names, complete } = useNames(files);
  const [size, setSize] = useState<Size>();
  const city = useMemo(
    () =>
      planCity(files, complete ? names : [], size ? mostFloors(size.rows) : 8),
    [files, complete, names, size?.rows],
  );
  const [selected, setSelected] = useState<Place | undefined>(() => {
    const building = city.buildings.findIndex(({ file }) => file.id === active);
    return building < 0 ? undefined : { building };
  });
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const redraw = useRef(() => {});
  // Changes with every picture, so React does not need to know.
  const scene = useRef({
    goal: 0,
    speed: 0,
    cell: { width: cellWidth, height: cellWidth * proportion },
    view: {
      left: -1,
      time: 0,
      cat: { x: 0, up: 0, way: 1, walking: false },
      fireworks: [],
    } as Omit<View, "selected" | "open" | "broken">,
  });
  const latest = useRef({ city, selected, size });
  latest.current = { city, selected, size };

  const house = selected && city.buildings[selected.building];
  const lit =
    selected?.window === undefined
      ? undefined
      : house?.windows.get(selected.window);

  /** Keeps the street on screen. A short one stands in the middle. */
  function within(left: number) {
    const { city, size } = latest.current;
    const room = city.width - (size?.columns ?? 0);
    return room < 0 ? room / 2 : clamp(left, 0, room);
  }
  function lookAt(building: number, atOnce = false) {
    const { city, size } = latest.current;
    const { left, width } = city.buildings[building];
    const now = scene.current;
    now.goal = within(left + width / 2 - (size?.columns ?? 0) / 2);
    now.speed = 0;
    if (atOnce) now.view.left = now.goal;
  }

  useLayoutEffect(() => {
    const node = area.current!;
    let grid: Grid | undefined;
    let show: (grid: Grid) => void;
    let request = 0;
    let last = 0;
    const still = () => !motionTime(1) || reducedMotion.matches;

    function paint() {
      if (!grid) return;
      const { view } = scene.current;
      drawCity(grid, latest.current.city, {
        ...view,
        left: Math.round(view.left),
        selected: latest.current.selected,
        open: active,
        broken,
      });
      show(grid);
    }
    function move(now: number) {
      request = requestAnimationFrame(move);
      if (now - last < frameTime - 2) return;
      // After a pause, such as a hidden tab, continue where it was.
      const passed = clamp((now - last) / 1000, 0, 0.1);
      last = now;
      const current = scene.current;
      const { view } = current;
      const { city, selected } = latest.current;
      if (current.speed) {
        // Slides on after a finger let go.
        current.goal = within(current.goal + current.speed * passed);
        current.speed *= Math.exp(-passed * 3);
        if (Math.abs(current.speed) < 2) current.speed = 0;
        view.left = current.goal;
      }
      view.time += passed;
      view.left += (current.goal - view.left) * (1 - Math.exp(-passed * 9));
      view.fireworks = view.fireworks.filter(
        ({ start }) => view.time - start < lifetime,
      );
      const house = city.buildings[selected?.building ?? 0];
      if (house) moveCat(view.cat, city, house.left + house.width / 2, passed);
      paint();
    }
    redraw.current = () => {
      if (!still()) return;
      const { view, goal } = scene.current;
      const { city, selected } = latest.current;
      const house = city.buildings[selected?.building ?? 0];
      view.left = goal;
      if (house) {
        view.cat.x = house.left + house.width / 2;
        view.cat.up = roofAt(city, view.cat.x);
      }
      view.fireworks = [];
      paint();
    };
    function resize() {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const wide = cellWidth * interfaceScale(node);
      // Whole pixels keep the characters sharp.
      const cell = {
        width: Math.max(1, Math.round(wide * scale)) / scale,
        height: Math.max(1, Math.round(wide * proportion * scale)) / scale,
      };
      const columns = Math.ceil(node.clientWidth / cell.width);
      const rows = Math.floor(node.clientHeight / cell.height);
      if (columns < 1 || rows < 1) return;
      grid = createGrid(columns, rows, cell.height / cell.width);
      show = createPainter(
        canvas.current!,
        glow.current!,
        grid,
        { bg, fg, accent, motion: 1 },
        scale,
        cell,
      );
      scene.current.cell = cell;
      setSize({ columns, rows });
      paint();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    const start = () => {
      cancelAnimationFrame(request);
      if (still()) redraw.current();
      else request = requestAnimationFrame(move);
    };
    start();
    reducedMotion.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      reducedMotion.removeEventListener("change", start);
    };
  }, [bg, fg, accent, active, broken]);

  // Another size or newly found functions can move every house.
  useLayoutEffect(() => {
    if (!size || !city.buildings.length) return;
    const first = scene.current.view.left === -1;
    lookAt(selected?.building ?? 0, true);
    if (first) {
      const { left, width } = city.buildings[selected?.building ?? 0];
      scene.current.view.cat.x = left + width / 2;
    }
    redraw.current();
  }, [city, size]);
  useEffect(() => redraw.current(), [selected]);

  function visit(place: Place | undefined) {
    const { city } = latest.current;
    const building = place && city.buildings[place.building];
    if (!building) return;
    const name =
      place.window === undefined
        ? undefined
        : building.windows.get(place.window);
    open({ doc: building.file, cell: name?.cell, line: name?.line });
  }

  const grip = useRef<
    | { x: number; left: number; moved: boolean; last: number; at: number }
    | undefined
  >(undefined);
  function placeUnder(event: { clientX: number; clientY: number }) {
    const box = area.current!.getBoundingClientRect();
    const { cell, view } = scene.current;
    const { rows } = latest.current.size!;
    const row = Math.floor((event.clientY - box.top) / cell.height);
    const x = (event.clientX - box.left) / cell.width + Math.round(view.left);
    return {
      x,
      row,
      place: placeAt(city, x, rows - groundRows(rows) - 1 - row),
    };
  }
  function press(event: PointerEvent) {
    if (event.button || !size) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { goal } = scene.current;
    scene.current.speed = 0;
    grip.current = {
      x: event.clientX,
      left: goal,
      moved: false,
      last: event.clientX,
      at: event.timeStamp,
    };
  }
  function drag(event: PointerEvent) {
    const held = grip.current;
    if (!size) return;
    if (!held) {
      if (event.pointerType === "mouse")
        area.current!.classList.toggle("on-house", !!placeUnder(event).place);
      return;
    }
    const way = event.clientX - held.x;
    if (Math.abs(way) > 6) held.moved = true;
    if (!held.moved) return;
    const current = scene.current;
    const { width } = current.cell;
    current.goal = current.view.left = within(held.left - way / width);
    const time = Math.max(1, event.timeStamp - held.at) / 1000;
    current.speed = clamp(
      (held.last - event.clientX) / width / time,
      -160,
      160,
    );
    held.last = event.clientX;
    held.at = event.timeStamp;
    redraw.current();
  }
  function release(event: PointerEvent) {
    const held = grip.current;
    grip.current = undefined;
    if (!held || !size) return;
    if (held.moved) {
      if (event.timeStamp - held.at > 80 || !motionTime(1))
        scene.current.speed = 0;
      return;
    }
    const { place, x, row } = placeUnder(event);
    if (!place) {
      const { view } = scene.current;
      view.fireworks = [...view.fireworks, launch(x, row, view.time)];
      return;
    }
    const again =
      place.building === selected?.building && place.window === selected.window;
    if (again) visit(place);
    else setSelected(place);
  }
  function key(event: KeyboardEvent) {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !city.buildings.length
    )
      return;
    if (event.key === "Enter") visit(selected);
    else if (/^(Arrow|Home$|End$)/.test(event.key)) {
      const next = selected ? step(city, selected, event.key) : { building: 0 };
      setSelected(next);
      lookAt(next.building);
      redraw.current();
    } else return;
    event.preventDefault();
  }
  // React listens to the wheel passively, which could not keep the page still.
  useEffect(() => {
    const node = area.current!;
    const turn = (event: WheelEvent) => {
      event.preventDefault();
      const current = scene.current;
      const way = event.deltaX || event.deltaY;
      current.speed = 0;
      current.goal = within(
        current.goal + (event.deltaMode ? way * 6 : way / current.cell.width),
      );
      redraw.current();
    };
    node.addEventListener("wheel", turn, { passive: false });
    return () => node.removeEventListener("wheel", turn);
  }, []);

  const lines = house?.file.cells
    ? house.file.cells.reduce(
        (sum, { source }) => sum + source.split("\n").length,
        0,
      )
    : house?.file.source.split("\n").length;
  return (
    <Modal wide title={t("Your project at night")} close={close}>
      <div className="city">
        <div
          className="city-view"
          ref={area}
          dir="ltr"
          role="application"
          tabIndex={0}
          data-focus
          aria-label={t(
            "A house for each file. Arrow keys move along the street and through the lit windows.",
          )}
          onPointerDown={press}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={() => (grip.current = undefined)}
          onKeyDown={key}
        >
          <canvas ref={canvas} aria-hidden="true" />
          <canvas ref={glow} aria-hidden="true" />
        </div>
        <div className="city-bar">
          <div role="status">
            {house ? (
              <>
                <b>
                  <FileIcon name={house.file.name} />
                  <bdi>{lit ? lit.name : basename(house.file.name)}</bdi>
                </b>
                <span>
                  {lit
                    ? t("{file}, line {line}", {
                        file: basename(house.file.name),
                        line: lit.line,
                      })
                    : [
                        !house.file.bytes &&
                          plural(lines!, "{count} line", "{count} lines"),
                        house.windows.size &&
                          plural(
                            house.windows.size,
                            "{count} lit window",
                            "{count} lit windows",
                          ),
                        broken.has(house.file.id) && t("Something is broken"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </span>
              </>
            ) : (
              <span>
                {files.length
                  ? t("Choose a house. Its lit windows are your functions.")
                  : t("Nobody lives here yet. Create a file to build a house.")}
              </span>
            )}
          </div>
          <button
            className="primary"
            disabled={!house}
            onClick={() => visit(selected)}
          >
            {lit ? t("Go to this function") : t("Open file")}
            <ArrowRight />
          </button>
        </div>
      </div>
    </Modal>
  );
}
