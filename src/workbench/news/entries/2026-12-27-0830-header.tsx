import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "F4 switches to the header",
  text: "One key goes from a source file to its header, and the same key goes back.",
  details: [
    <>
      A header and a source belong together when they have the same name, such
      as <code>list.c</code> and <code>list.h</code>, also in different folders.
    </>,
    <>
      To see both at once, press <kbd>Shift + F4</kbd>.
    </>,
  ],
  Banner: () => (
    <Banner tone="fn">
      <path className="surface stroke soft" d="M112 10h44l12 12v40h-56z" />
      <path className="surface stroke" d="M92 20h44l12 12v40H92z" />
      <path className="stroke" d="M104 42h28M104 54h20" />
      <path className="stroke" d="M190 28c16 4 16 26 0 30M196 22l-7 6 7 6" />
    </Banner>
  ),
};
export default update;
