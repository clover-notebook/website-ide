import { gold, green, plain, rose, sky } from "../loading/grid.ts";

// Everybody who runs, looking to the right. Each has two pictures for running
// and is three rows high.

export type Animal = { tone: number; frames: string[][]; bounce: number };

export const animals: Animal[] = [
  {
    tone: plain,
    bounce: 0,
    frames: [
      ["/   /\\_/\\ ", "\\__( o.o )", " / \\  / \\ "],
      ["~   /\\_/\\ ", "\\__( o.o )", "  |/  |/  "],
    ],
  },
  {
    tone: rose,
    bounce: 1.4,
    frames: [
      ["     (\\(\\ ", " o__( ^.^)", "  (_/ (_/ "],
      ["     (\\(\\ ", " o__( ^.^)", " _/ _/    "],
    ],
  },
  {
    tone: gold,
    bounce: 0,
    frames: [
      ["      __  ", " \\___( o)>", "  \\___)   "],
      ["      __  ", " \\___( -)>", "  (___/   "],
    ],
  },
  {
    tone: green,
    bounce: 0,
    frames: [
      ["   ____   ", " _/_/\\_\\_o", "  uu   uu "],
      ["   ____   ", " _/\\_/\\_\\o", "   uu uu  "],
    ],
  },
  {
    tone: sky,
    bounce: 0,
    frames: [
      ["  .--. \\ /", " ( @  ) oo", "~~~~~~~~~/"],
      ["  .--. | |", " (  @ ) oo", "_~~_~~_~~/"],
    ],
  },
];
export const animalWidth = 10;
