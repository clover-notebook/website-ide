import { Banner } from "../Banner";
import type { Update } from "../updates";

// One start for each program. The second one is chosen.
const programs = [14, 40, 66];

const update: Update = {
  title: "Several programs in one project",
  text: "Your app, its tests, a benchmark: list them once, then choose beside Run which one starts, whichever file is open.",
  details: [
    <>
      Each has its own arguments, and can read a file as if you typed it, like{" "}
      <code>app &lt; numbers.txt</code>.
    </>,
    <>
      The programs of a <code>CMakeLists.txt</code> are there by themselves. Add
      others in <b>Project settings</b>, in the Run menu.
    </>,
    <>The debugger and the other tools start the chosen program too.</>,
  ],
  Banner: () => (
    <Banner tone="fn">
      <path className="stroke soft" d="M40 40H92C124 40 116 14 148 14H170" />
      <path className="stroke soft" d="M40 40H92C124 40 116 66 148 66H170" />
      <path className="stroke" d="M40 40H170" />
      <path className="solid" d="M24 29L44 40L24 51Z" />
      {programs.map((y) => (
        <g key={y}>
          <rect
            className={y === 40 ? "surface" : "thin soft"}
            x="172"
            y={y - 9}
            width="96"
            height="18"
            rx="5"
          />
          <path
            className={y === 40 ? "stroke" : "stroke soft"}
            d={`M184 ${y}H${y === 40 ? 240 : y === 14 ? 222 : 232}`}
          />
        </g>
      ))}
      <circle className="solid" cx="256" cy="40" r="3" />
    </Banner>
  ),
};
export default update;
