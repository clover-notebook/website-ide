import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Fix mistakes with one click",
  text: "A missing semicolon, a missing #include or the wrong printf format: the message now comes with its fix.",
  details: [
    <>
      Click the fix under <b>Problems</b>, or point at the underlined code. In
      the line itself, <kbd>Ctrl + .</kbd> does it.
    </>,
    <>
      The right header is found for the standard library, the included libraries
      and your own project.
    </>,
  ],
  Banner: () => (
    <Banner tone="string">
      <path className="stroke soft" d="M70 26h74M70 54h52" />
      <path className="stroke" d="M70 40h92" />
      <path
        className="stroke"
        d="M70 46q4-4 8 0t8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0"
      />
      <circle className="surface stroke" cx="206" cy="40" r="22" />
      <path className="stroke" d="M196 40l7 8 14-16" />
    </Banner>
  ),
};
export default update;
