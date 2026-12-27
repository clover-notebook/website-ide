import { Banner } from "../Banner";
import type { Update } from "../updates";
import picture from "./debugger.webp";

// Lines of code across the banner. The program waits before the third.
const code = [
  { y: 14, from: 60, to: 150 },
  { y: 27, from: 76, to: 228 },
  { y: 53, from: 76, to: 196 },
  { y: 66, from: 60, to: 104 },
];

const update: Update = {
  title: "A debugger",
  text: "Click beside a line, start your program with the bug next to Run, and it stops right there. Then go on line by line and look at every value.",
  details: [
    <>
      Open structures, pointers, arrays and C++ containers to look inside. What
      changed since the last step lights up.
    </>,
    <>
      Give a breakpoint a condition such as <code>i == 10</code>, and watch
      expressions of your own.
    </>,
    <>
      <kbd>F10</kbd> goes to the next line, <kbd>F7</kbd> into a function,{" "}
      <kbd>F8</kbd> on to the next breakpoint. It works across files and with
      threads.
    </>,
  ],
  pictures: [
    {
      src: picture,
      alt: "The debugger stopped inside a function that adds up a linked list, with its variables beside the code",
    },
  ],
  Banner: () => (
    <Banner tone="brand-heart">
      {code.map(({ y, from, to }) => (
        <path key={y} className="stroke soft" d={`M${from} ${y}H${to}`} />
      ))}
      <rect className="surface" x="48" y="33" width="288" height="14" rx="3" />
      <path className="stroke" d="M76 40H172M184 40H214" />
      <circle className="thin soft" cx="28" cy="40" r="13" />
      <circle className="solid" cx="28" cy="40" r="6" />
      <path
        className="stroke"
        d="M262 20C290 20 290 60 266 60M272 54L265 60L272 66"
      />
    </Banner>
  ),
};
export default update;
