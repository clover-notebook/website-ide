import { Banner } from "../Banner";
import type { Update } from "../updates";

// The same word on three lines. The first two have the new text already.
const lines = [
  { y: 18, from: 40, word: 92, to: 236, done: true },
  { y: 40, from: 40, word: 138, to: 282, done: true },
  { y: 62, from: 40, word: 72, to: 206, done: false },
];

const update: Update = {
  title: "Replace in all files",
  text: "Press Ctrl+Shift+F, open the arrow, and change a text everywhere at once. You see each new line before it happens.",
  details: [
    <>
      Replace one place, a whole file or everything. <b>Undo</b> takes the last
      replacement back.
    </>,
    <>
      The search itself has match case, whole words and patterns now, such as{" "}
      <code>get_(\w+)</code>, whose parts you can use again with <code>$1</code>
      .
    </>,
  ],
  Banner: () => (
    <Banner tone="number">
      {lines.map(({ y, from, word, to, done }) => (
        <g key={y}>
          <path
            className="stroke soft"
            d={`M${from} ${y}H${word - 8}M${word + 58} ${y}H${to}`}
          />
          <rect
            className={done ? "solid" : "stroke"}
            x={word}
            y={y - 6}
            width="50"
            height="12"
            rx="3"
          />
        </g>
      ))}
    </Banner>
  ),
};
export default update;
