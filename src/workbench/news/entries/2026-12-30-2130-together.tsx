import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Code together, live",
  text: "Send a link and write in the same files at the same time. Nobody needs an account or has to install anything.",
  details: [
    <>
      Click the symbol with two people at the top, or choose{" "}
      <b>File → Code together…</b>.
    </>,
    <>
      You let each person in yourself, to edit or only to look, and can remove
      them at any time.
    </>,
    <>
      Everything is encrypted between your browsers. The server in between can’t
      read your code and keeps nothing.
    </>,
  ],
  Banner: () => (
    <Banner tone="type">
      {/* Two people in the same code, each with a name at their cursor. */}
      <path
        className="stroke soft"
        d="M48 26H118M64 42H84M64 58H190M206 58H238M48 72H60"
      />
      <path className="stroke" d="M124 18V34M244 50V66" />
      <rect className="solid" x="124" y="6" width="38" height="13" rx="3" />
      <rect className="surface" x="244" y="38" width="38" height="13" rx="3" />
      <path className="paper" d="M132 12.5H154" />
      <path className="stroke" d="M252 44.5H274" />
    </Banner>
  ),
};
export default update;
