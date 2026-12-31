import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Try a function",
  text: "Call one function with sliders and see its answers as a graph, without writing a main for it.",
  details: [
    <>
      Right-click in a function and choose <b>Try this function</b>. The answer
      follows while you move a slider or change the code.
    </>,
    <>
      It works with numbers, true and false, names of an <code>enum</code>,
      texts, lists and structures, in C and C++.
    </>,
    <>
      Click a parameter to put it on the x-axis, and choose where the axis
      begins and ends.
    </>,
  ],
  Banner: () => (
    <Banner tone="string">
      {/* A slider, and the curve that it moves along. */}
      <path className="thin soft" d="M28 74H292M44 10V82" />
      <path
        className="stroke"
        d="M44 58C74 58 82 18 112 18S150 66 180 66S220 30 246 26S280 24 292 24"
      />
      <path className="thin soft" d="M112 18V74" strokeDasharray="3 3" />
      <circle className="solid" cx="112" cy="18" r="6" />
      <circle className="surface" cx="112" cy="74" r="6" />
    </Banner>
  ),
};
export default update;
