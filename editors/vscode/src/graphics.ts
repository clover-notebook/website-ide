import * as vscode from "vscode";
import type { Controls, Frame } from "../../../src/runtime/protocol";
import { graphicsType, type OutputMetadata } from "./format";

/** Between the extension and the output that shows the window of a program. */
export type GraphicsMessage = { id: string; frame: Frame };
export type ControlsMessage = { id: string; controls: Controls };

const still = (): Controls => ({ x: 0, y: 0, keys: [], buttons: 0 });

/** The windows of raylib and SDL programs in the built-in compiler, each an
 * output below its cell. */
export class Graphics implements vscode.Disposable {
  private readonly messages = vscode.notebooks.createRendererMessaging(
    "clover-notebook.charts",
  );
  private readonly open = new Map<string, Window>();
  private readonly listening = this.messages.onDidReceiveMessage(
    ({ message }: { message: ControlsMessage }) =>
      this.open.get(message.id)?.hear(message.controls),
  );

  window() {
    const id = crypto.randomUUID();
    const window = new Window(
      id,
      (frame) =>
        void this.messages.postMessage({ id, frame } satisfies GraphicsMessage),
      () => this.open.delete(id),
    );
    this.open.set(id, window);
    return window;
  }
  dispose() {
    this.listening.dispose();
  }
}

export class Window {
  private controls = still();
  private last: Frame | undefined;
  output: vscode.NotebookCellOutput | undefined;

  constructor(
    private readonly id: string,
    private readonly post: (frame: Frame) => void,
    readonly close: () => void,
  ) {}

  hear({ typed = "", wheel = 0, ...now }: Controls) {
    this.controls = {
      ...now,
      typed: (this.controls.typed ?? "") + typed,
      wheel: (this.controls.wheel ?? 0) + wheel,
    };
  }
  /** What was pressed. The program gets each letter only once. */
  take() {
    const { controls } = this;
    this.controls = { ...controls, typed: "", wheel: 0 };
    return controls;
  }
  /** Returns an output to add, for the first picture. */
  show(frame: Frame, metadata: OutputMetadata) {
    this.last = frame;
    if (this.output) return void this.post(frame);
    // The file doesn't keep it.
    this.output = new vscode.NotebookCellOutput([this.item()!], {
      ...metadata,
      extra: true,
    });
    return this.output;
  }
  /** The last picture, which stays. */
  item() {
    return (
      this.last &&
      vscode.NotebookCellOutputItem.json(
        { id: this.id, frame: this.last } satisfies GraphicsMessage,
        graphicsType,
      )
    );
  }
}
