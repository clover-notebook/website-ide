import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "More Git in the Commit panel",
  text: "Undo the changes of one file, set your work aside for later, and look at every earlier commit.",
  details: [
    <>
      <b>Set aside</b> clears your files and keeps your changes.{" "}
      <b>Bring back</b> puts them on top again, also on another branch.
    </>,
    <>
      <b>Earlier commits</b> shows what each one changed, and brings back a file
      as it was then.
    </>,
    <>
      Right-click in the code and choose <b>Who changed each line</b> to see
      names and dates beside it.
    </>,
  ],
  Banner: () => (
    <Banner tone="type">
      <path className="stroke" d="M40 56h200" />
      <path className="stroke soft" d="M84 56c22 0 18-32 42-32h52" />
      <circle className="surface stroke" cx="60" cy="56" r="7" />
      <circle className="surface stroke" cx="112" cy="56" r="7" />
      <circle className="surface stroke" cx="164" cy="56" r="7" />
      <circle className="solid" cx="220" cy="56" r="8" />
      <circle className="surface stroke" cx="142" cy="24" r="7" />
      <circle className="surface stroke" cx="186" cy="24" r="7" />
    </Banner>
  ),
};
export default update;
