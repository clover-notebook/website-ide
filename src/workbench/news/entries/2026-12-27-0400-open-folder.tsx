import { Banner } from "../Banner";
import type { Update } from "../updates";

const update: Update = {
  title: "Open a whole folder",
  text: "Choose a folder on your computer, and it opens as a project with all of its files. What your program writes can join the project too.",
  details: [
    <>
      <b>Open folder</b> is on the start page and in the File menu. Object files
      and downloaded packages stay out by themselves.
    </>,
    <>
      Drop a folder on the page to add it to the project that is already open.
    </>,
    <>
      After a run, <b>Files</b> beside the terminal lists what the program
      wrote. <b>Keep in project</b> puts a file where the program put it.
    </>,
  ],
  Banner: () => (
    <Banner tone="string">
      <path
        className="thin soft"
        d="M126 24V20C126 17 128 15 131 15H149L155 22H189C192 22 194 24 194 27V32"
      />
      <path
        className="surface"
        d="M120 34H200C203 34 205 36 204 39L198 63C197 66 195 67 192 67H128C125 67 123 66 122 63L116 39C115 36 117 34 120 34Z"
      />
      <path className="stroke soft" d="M30 24H62M30 40H78M30 56H54" />
      <path className="stroke" d="M82 40H104M97 33L104 40L97 47" />
      <path className="stroke soft" d="M242 24H290M242 40H274M242 56H284" />
      <path className="stroke" d="M236 40H214M221 33L214 40L221 47" />
    </Banner>
  ),
};
export default update;
