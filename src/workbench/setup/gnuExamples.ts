import type { Language } from "../../language.ts";
import { msg } from "../../i18n/translate.ts";

type Example = { code: string; detail: string };

/** Clear at a glance, but Clang accepts it in every standard. */
export const gnuShortcut: Example = {
  code: "case 1 ... 5:",
  detail: msg(
    "Covers several values at once. GCC and Clang accept it either way, but other compilers may not.",
  ),
};

/**
 * What really fails without the extensions. The languages differ, because C++
 * always has M_PI here. tests/gnuExamples.test.ts tries all of them.
 */
export const gnuExamples: Record<Language, Example> = {
  c: {
    code: "double area = M_PI * r * r;",
    detail: msg(
      "M_PI, the number π, isn't part of official C. Without the extensions, your compiler may not know it.",
    ),
  },
  "c++": {
    code: "typeof(a) b = a;",
    detail: msg(
      "typeof isn't part of official C++. Without the extensions, write decltype instead.",
    ),
  },
};
