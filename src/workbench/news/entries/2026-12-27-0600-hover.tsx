import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Point at a name to see what it is",
  text: "Rest the pointer on a function, a variable or a type to see its declaration and the comment written above it.",
  details: [
    <>
      It works for your own code and for libraries, and shows the real type
      behind <code>auto</code> in C++.
    </>,
    <>While the debugger is stopped, you also see the value.</>,
  ],
  Banner: () => (
    <Banner tone="accent">
      <path className="stroke soft" d="M84 66h44M184 66h52" />
      <path className="stroke" d="M136 66h40" />
      <rect
        className="surface stroke"
        x="118"
        y="8"
        width="112"
        height="44"
        rx="5"
      />
      <path className="stroke" d="M130 21h22M158 21h46" />
      <path className="stroke soft thin" d="M130 32h84M130 41h58" />
      <path className="solid" d="M158 62l0 15 4-4 3 6 3-1.500-3-6 6 0z" />
    </Banner>
  ),
};
export default update;
