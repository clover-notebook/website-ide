import { Banner } from "../Banner";
import type { Update } from "../updates";

const lanterns = [
  { x: 74, y: 40, size: 1 },
  { x: 118, y: 22, size: 0.6 },
  { x: 160, y: 46, size: 1.25 },
  { x: 208, y: 24, size: 0.7 },
  { x: 250, y: 42, size: 0.95 },
];

const update: Update = {
  title: "Eight new loading pictures",
  text: "If Clover Notebook takes a moment to load, you may now see northern lights, a black hole, a peacock or lanterns over a lake, all made of letters.",
  details: [
    <>
      They are mostly in the color of your theme, now with touches of gold,
      rose, blue and violet.
    </>,
    <>
      Add <code>?loading</code> to the address to see them on purpose, or{" "}
      <code>?loading=lanterns</code> to start with one.
    </>,
  ],
  Banner: () => (
    <Banner tone="number">
      {lanterns.map(({ x, y, size }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          <path className="surface" d="M-9 -13Q0 -17 9 -13L7 11H-7Z" />
          <path className="thin soft" d="M-3 -14L-2.5 11M3 -14L2.5 11" />
          <circle className="solid" cy="7" r="2.5" />
        </g>
      ))}
      <path
        className="stroke soft"
        d="M52 72h42M108 72h22M146 72h30M196 72h64"
      />
    </Banner>
  ),
};
export default update;
