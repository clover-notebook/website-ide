import { Banner } from "../Banner";
import type { Update } from "../updates";

const keys = ["h", "j", "k", "l"];

const update: Update = {
  title: "Vim controls",
  text: "Edit files and notebooks with the keys and modes of Vim. Turn them on in Settings → Editor.",
  details: [
    <>
      Motions, text objects, macros, registers, marks and <code>:s</code> work
      as in Vim. One <kbd>u</kbd> takes back a whole command.
    </>,
    <>
      <code>:q</code> closes a tab, and even <code>:q!</code> keeps your
      changes. <kbd>gd</kbd> goes to a definition and <kbd>]d</kbd> to the next
      problem.
    </>,
    <>
      Type <code>:help</code> in an editor for a short guide.
    </>,
  ],
  Banner: () => (
    <Banner tone="string">
      {keys.map((key, i) => (
        <g key={key} transform={`translate(${76 + i * 34} 26)`}>
          <rect className="surface" width="28" height="28" rx="6" />
          <text className="ink" x="14" y="19" textAnchor="middle">
            {key}
          </text>
        </g>
      ))}
      <text className="ink" x="222" y="46">
        :q
      </text>
      <rect className="solid" x="243" y="32" width="9" height="18" />
      <path className="stroke soft" d="M222 62h40M76 66h96" />
    </Banner>
  ),
};
export default update;
