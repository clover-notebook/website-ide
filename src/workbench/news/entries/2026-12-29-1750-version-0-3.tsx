import { Banner, Lines } from "../Banner";
import type { Update } from "../updates";

// Four-pointed sparks around the number.
const sparks = [
  { x: 62, y: 26, size: 0.8 },
  { x: 84, y: 58, size: 0.5 },
  { x: 240, y: 20, size: 0.55 },
  { x: 262, y: 50, size: 0.9 },
];

const update: Update = {
  title: "0.3.0 is here",
  text: "A new version of Clover Notebook, with C++, C23, a debugger and everything else added since 0.2.",
  details: [
    <>
      You already have it: the website is always the newest version. To keep
      this one, download it from{" "}
      <a
        href="https://github.com/clover-notebook/website-ide/releases/tag/v0.3.0"
        target="_blank"
        rel="noreferrer"
      >
        its page on GitHub
      </a>
      .
    </>,
  ],
  Banner: () => (
    <Banner tone="accent">
      <Lines
        count={12}
        line={(t) => `M0 ${84 - t * 34}Q160 ${40 + t * 70} 320 ${84 - t * 34}`}
      />
      <g transform="translate(160 54) scale(2.7)">
        <text className="ink" textAnchor="middle">
          0.3.0
        </text>
      </g>
      {sparks.map(({ x, y, size }) => (
        <path
          key={x}
          className="solid"
          transform={`translate(${x} ${y}) scale(${size})`}
          d="M0 -11Q1.5 -1.5 11 0Q1.5 1.5 0 11Q-1.5 1.5 -11 0Q-1.5 -1.5 0 -11Z"
        />
      ))}
    </Banner>
  ),
};
export default update;
