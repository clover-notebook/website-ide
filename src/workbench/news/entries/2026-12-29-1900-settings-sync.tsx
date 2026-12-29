import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Your settings, everywhere",
  text: "Sync with GitHub now keeps your settings the same in every browser and in the desktop app.",
  details: [
    <>
      Your theme and colors, language, code font, and your choices for the
      editor, the compiler and printing come along.
    </>,
    <>
      In the desktop app, sign in to GitHub and turn on{" "}
      <b>Settings and snippets</b> in the sync window.
    </>,
    <>
      To keep the settings of one browser apart, turn off{" "}
      <b>Sync my settings too</b> in the sync window.
    </>,
  ],
  Banner: () => (
    <Banner tone="string">
      <rect className="surface" x="62" y="14" width="84" height="50" rx="6" />
      <rect className="surface" x="174" y="14" width="84" height="50" rx="6" />
      <path className="thin" d="M74 28H134M74 39H134M74 50H134" />
      <path className="thin" d="M186 28H246M186 39H246M186 50H246" />
      <path
        className="stroke"
        d="M88 25V31M118 36V42M100 47V53M200 25V31M230 36V42M212 47V53"
      />
      <path className="stroke soft" d="M151 34H169M164 29L169 34L164 39" />
      <path className="stroke soft" d="M169 48H151M156 43L151 48L156 53" />
    </Banner>
  ),
};
export default update;
