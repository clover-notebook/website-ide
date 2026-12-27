import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Two files side by side",
  text: "Press Shift+F4 in a source file and its header opens next to it. Press it again to go back to one.",
  details: [
    <>
      Drag any tab onto the editor, or choose <b>Open beside</b> in a file’s
      menu, to pair other files, notebooks and previews.
    </>,
    <>
      Run, the menus and the shortcuts follow the file you clicked last. Drag
      the line between the two to change their width.
    </>,
  ],
  Banner: () => (
    <Banner tone="meta">
      <rect
        className="surface stroke"
        x="70"
        y="10"
        width="86"
        height="60"
        rx="5"
      />
      <rect
        className="surface stroke"
        x="164"
        y="10"
        width="86"
        height="60"
        rx="5"
      />
      <path className="stroke" d="M82 24h40M82 36h58M82 48h30" />
      <path
        className="stroke soft"
        d="M176 24h52M176 36h34M176 48h60M176 60h22"
      />
      <path className="solid" d="M82 57h12v4h-12z" />
    </Banner>
  ),
};
export default update;
