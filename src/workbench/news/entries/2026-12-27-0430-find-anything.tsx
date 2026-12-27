import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Find any function",
  text: "Press Ctrl+K and type a part of its name. The search now knows every function, type and macro of your project, next to files and commands.",
  details: [
    <>
      It goes straight to the definition, in source files, headers and
      notebooks.
    </>,
    <>
      The start of any word is enough: <code>add</code> finds{" "}
      <code>list_add()</code> and <code>area</code> finds{" "}
      <code>Circle::area()</code>.
    </>,
  ],
  Banner: () => (
    <Banner tone="keyword">
      <path className="stroke soft" d="M28 18H70M28 32H54M28 46H78M28 60H62" />
      <path
        className="stroke soft"
        d="M250 18H292M266 32H292M242 46H292M258 60H292"
      />
      <path
        className="stroke"
        d="M128 22C118 22 124 40 113 40C124 40 118 58 128 58"
      />
      <path
        className="stroke"
        d="M192 22C202 22 196 40 207 40C196 40 202 58 192 58"
      />
      <circle className="surface" cx="157" cy="37" r="14" />
      <circle className="stroke" cx="157" cy="37" r="14" />
      <path className="stroke" d="M167 47L178 58" />
    </Banner>
  ),
};
export default update;
