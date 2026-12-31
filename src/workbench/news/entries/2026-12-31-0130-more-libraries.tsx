import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Nineteen more headers to include",
  text: "Physics for games, QR codes, ZIP files, encryption, numbers of any size and more. Write the #include and press Run.",
  details: [
    <>
      In C and C++: Chipmunk, FastNoise Lite, LibTomMath, miniz, Monocypher,
      NanoSVG, QR Code generator, TinyExpr, uthash and utf8proc.
    </>,
    <>
      Only for C++: JSON for Modern C++, toml++, {"{fmt}"}, Magic Enum, Eigen,
      GLM and doctest.
    </>,
    <>
      <b>Libraries</b> has an example of each, such as a pile of boxes that you
      can knock over.
    </>,
  ],
  Banner: () => (
    <Banner tone="number">
      {/* A pile of boxes, and the ball that is about to hit it. */}
      <path className="stroke" d="M24 72H296" />
      <path className="thin soft" d="M52 14C92 14 128 26 158 46" />
      <circle className="solid" cx="168" cy="50" r="7" />
      <rect className="surface" x="200" y="54" width="18" height="18" rx="2" />
      <rect className="surface" x="220" y="54" width="18" height="18" rx="2" />
      <rect className="surface" x="240" y="54" width="18" height="18" rx="2" />
      <rect className="surface" x="210" y="35" width="18" height="18" rx="2" />
      <rect className="surface" x="230" y="35" width="18" height="18" rx="2" />
      <g transform="rotate(14 229 24)">
        <rect className="solid" x="220" y="15" width="18" height="18" rx="2" />
      </g>
    </Banner>
  ),
};
export default update;
