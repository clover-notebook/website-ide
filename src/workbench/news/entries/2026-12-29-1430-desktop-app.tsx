import { Banner } from "../Banner";
import type { Update } from "../updates";
import desktopApp from "./desktop-app.webp";

const update: Update = {
  title: "The desktop app is here",
  text: "Clover Notebook is now also an app for Windows, macOS and Linux. Version 0.1 is a first preview, free and open source.",
  details: [
    <>
      The compiler and the debugger are ready as soon as it’s installed, and
      programs run directly on your computer.
    </>,
    <>
      It opens the same notebooks, and <b>File → Sync with GitHub</b> can keep
      your work the same in both.
    </>,
    <>
      It isn’t signed yet, so Windows and macOS warn you at the first start.{" "}
      <a
        href="https://clover-notebook.net/get.html#desktop"
        target="_blank"
        rel="noreferrer"
      >
        Download it
      </a>
    </>,
  ],
  pictures: [
    {
      src: desktopApp,
      alt: "The desktop app with a C++ project. The program has run in the terminal below the code.",
    },
  ],
  Banner: () => (
    <Banner tone="keyword">
      <rect className="surface" x="92" y="8" width="136" height="54" rx="6" />
      <path className="thin" d="M92 20H228M118 20V62" />
      <path className="stroke soft" d="M99 30H111M99 39H108M99 48H111" />
      <path
        className="stroke soft"
        d="M128 30H146M128 41H142M128 52H150M182 30H218M190 41H214M184 52H206"
      />
      <path className="stroke" d="M166 26V48M157 40L166 49L175 40" />
      <path className="thin" d="M150 62V72M170 62V72M136 72H184" />
    </Banner>
  ),
};
export default update;
