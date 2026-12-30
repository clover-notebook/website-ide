import { Banner } from "../Banner";
import type { Update } from "../updates";

// Lines of code that scroll away below the ones that stay.
const code = [
  { y: 49, from: 108, to: 236 },
  { y: 60, from: 108, to: 204 },
  { y: 71, from: 108, to: 222 },
];

const update: Update = {
  title: "Always know where you are",
  text: "Scroll through a long function and its first line stays at the top, with the class, loops and conditions around the code you see.",
  details: [
    <>Click one of these lines to go there.</>,
    <>It works in C and C++, in files and in long notebook cells.</>,
    <>
      To turn it off, open <b>Settings → Editor</b> and look for{" "}
      <b>First lines stay at the top</b>.
    </>,
  ],
  Banner: () => (
    <Banner tone="fn">
      {code.map(({ y, from, to }) => (
        <path key={y} className="stroke soft" d={`M${from} ${y}H${to}`} />
      ))}
      <rect className="surface" x="64" y="10" width="192" height="28" rx="5" />
      <path className="stroke" d="M76 19H172M92 29H214" />
    </Banner>
  ),
};
export default update;
