import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "The same charts everywhere",
  text: "Programs you run in VS Code, Code::Blocks or CLion now show charts, pictures and sounds as Clover Notebook does.",
  details: [
    <>
      Outside Clover Notebook, <code>plot.h</code>, <code>picture.h</code> and{" "}
      <code>sound.h</code> save a web page. It now has the same colors, values
      under the pointer and download buttons, in light and dark.
    </>,
    <>
      With <code>#define CLOVER_OPEN_PAGE</code> above the includes, the page
      opens by itself when the program ends.
    </>,
    <>
      The new files are on GitHub, in{" "}
      <a
        href="https://github.com/clover-notebook/clover-libraries"
        target="_blank"
        rel="noreferrer"
      >
        clover-libraries
      </a>
      . Copy them again to update a program.
    </>,
  ],
  Banner: () => (
    <Banner tone="accent">
      <path className="surface stroke soft" d="M57 14h78v44h-78z" />
      <path className="stroke" d="M67 46c10-30 18-30 28-8s18 8 30-12" />
      <path className="stroke soft" d="M149 31h22M149 41h22" />
      <path className="surface stroke" d="M185 14h78v44h-78z" />
      <path className="stroke" d="M195 46c10-30 18-30 28-8s18 8 30-12" />
    </Banner>
  ),
};
export default update;
