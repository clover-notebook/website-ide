import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Go back to where you were",
  text: "You looked at a definition and want to return to your line? Press Ctrl + F12.",
  details: [
    <>
      It works after every jump: to a definition, a search result, a problem or
      another file. <kbd>Ctrl + Shift + F12</kbd> goes forward again.
    </>,
    <>
      Both are in the <b>Edit</b> menu too.
    </>,
  ],
  Banner: () => (
    <Banner tone="warn">
      <rect
        className="surface stroke"
        x="44"
        y="22"
        width="66"
        height="38"
        rx="5"
      />
      <rect
        className="surface stroke"
        x="172"
        y="22"
        width="66"
        height="38"
        rx="5"
      />
      <path
        className="stroke soft"
        d="M54 34h30M54 48h44M182 34h42M182 48h24"
      />
      <path className="stroke" d="M162 41h-42M130 32l-10 9 10 9" />
    </Banner>
  ),
};
export default update;
