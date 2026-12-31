import type { Parameter, TryFunction } from "./read.ts";
import type { Shape } from "./shapes.ts";
import { common, onlyC, onlyCpp } from "./support.ts";

// Writes a program that calls one function with what it is asked for. It begins
// with the text of the file, so static functions can be called too.

/** More elements of a list than this are not shown. */
const mostShown = 1000;

/** Fills a variable with what was typed for it. */
function fill(shape: Shape, target: string, cpp: boolean): string {
  switch (shape.kind) {
    case "number":
      return `CLOVER_SET(${target});`;
    case "text":
      return shape.fixed
        ? `strncpy(${target}, clover_text(), sizeof(${target}) - 1);`
        : `${target} = clover_text();`;
    case "list": {
      const each = shape.fixed
        ? `if (i < sizeof(${target}) / sizeof(${target}[0])) CLOVER_SET(${target}[i]); else clover_word();`
        : shape.vector
          ? `${shape.element.type} clover_one; clover_set(clover_one); ${target}.push_back(clover_one);`
          : `CLOVER_SET(${target}[i]);`;
      const loop = `for (size_t i = 0; i < clover_length; i++) { ${each} }`;
      const type = shape.element.type;
      // Room for functions that go too far, so that they do no harm.
      const room =
        shape.fixed || shape.vector
          ? ""
          : `${target} = (${type} *)clover_room(sizeof(${type}) * (clover_length + 1024));`;
      return `{ size_t clover_length = clover_count(); ${room} ${loop} }`;
    }
    case "structure":
      return shape.fields
        .map((field) => fill(field.shape, `${target}.${field.name}`, cpp))
        .join("\n");
    case "other":
      return "";
  }
}

/** Writes down a value. `count` is the length of a list behind a pointer. */
function show(shape: Shape, value: string, count?: string): string {
  switch (shape.kind) {
    case "number":
      return `CLOVER_SHOW(${value});`;
    case "text":
      return shape.object
        ? `clover_show(${value});`
        : shape.fixed
          ? `clover_put_text('t', ${value}, sizeof(${value}));`
          : `clover_show_text(${value});`;
    case "list": {
      if (shape.vector) return `clover_show(${value});`;
      const length = shape.fixed
        ? `sizeof(${value}) / sizeof(${value}[0])`
        : (count ?? "1");
      return `putchar('['); for (size_t i = 0; i < ${length} && i < ${mostShown}; i++) { CLOVER_SHOW(${value}[i]); putchar(','); } putchar(']');`;
    }
    case "structure":
      return `putchar('{'); ${shape.fields
        .map(
          (field) =>
            `fputs("${field.name}=", stdout); ${show(field.shape, `${value}.${field.name}`)} putchar(',');`,
        )
        .join(" ")} putchar('}');`;
    case "other":
      return shape.pointer ? `putchar(${value} ? 'p' : '0');` : "putchar('?');";
  }
}

function argument({ shape, address, reference }: Parameter, name: string) {
  return shape.kind === "structure" && address && !reference
    ? `&${name}`
    : name;
}

function declare({ shape }: Parameter, name: string, cpp: boolean) {
  switch (shape.kind) {
    case "text":
      return `${shape.object ? "std::string" : "char *"} ${name};`;
    case "list":
      return shape.vector
        ? `std::vector<${shape.element.type}> ${name};`
        : `${shape.element.type} *${name}; size_t ${name}_count = strtoull(clover_at, NULL, 10);`;
    case "number":
      return `${shape.type} ${name};`;
    case "structure":
      return `${shape.type} ${name}${cpp ? "{}" : ""}; ${cpp ? "" : `memset(&${name}, 0, sizeof ${name});`}`;
    case "other":
      return "";
  }
}

/** Whether the function can leave something else in it. */
export const canChange = ({ shape, address, reference }: Parameter) =>
  address || reference || (shape.kind === "text" && !shape.object);

export function harness(
  /** The file, or a line that includes it when it is a header. */
  source: string,
  fn: TryFunction,
  cpp: boolean,
) {
  const names = fn.parameters.map((_, i) => `clover_${i}`);
  const before = fn.parameters
    .map(
      (it, i) =>
        `${declare(it, names[i], cpp)}\n${fill(it.shape, names[i], cpp)}`,
    )
    .join("\n");
  const call = `${fn.fullName}(${fn.parameters
    .map((it, i) => argument(it, names[i]))
    .join(", ")})`;
  const { answer } = fn;
  let result: string;
  if (!answer) result = `${call}; clover_begin_answer(); putchar('v');`;
  else {
    const deep =
      fn.answerAddress &&
      (answer.kind === "structure" || answer.kind === "list");
    const shown = !deep
      ? show(answer, "clover_result")
      : `if (!clover_result) putchar('0'); else { ${
          answer.kind === "structure"
            ? show(answer, "(*clover_result)")
            : "CLOVER_SHOW(*clover_result);"
        } }`;
    result = `${cpp ? `auto &&clover_result = ${call};` : `__typeof__(${call}) clover_result = ${call};`}
clover_begin_answer(); ${shown}`;
  }
  const changed = fn.parameters
    .map((it, i) =>
      canChange(it)
        ? `putchar('\\t'); ${show(it.shape, names[i], `${names[i]}_count`)}`
        : "",
    )
    .filter(Boolean)
    .join("\n");
  const whole = `${before}\n${result}\n${changed}`;
  const body = cpp
    ? `try {\n${whole}\n} catch (const std::exception &error) { clover_begin_answer(); clover_put_text('x', error.what(), 10000); } catch (...) { clover_begin_answer(); putchar('x'); }`
    : `{\n${whole}\n}`;
  return `#pragma clang diagnostic ignored "-Weverything"
#define main clover_main_of_program
#line 1
${source}
#undef main
#line 1 "${ownName}"
${common}${cpp ? onlyCpp : onlyC}
int main(void) {
${fn.namespaces.map((name) => `using namespace ${name};`).join("\n")}
while (clover_next()) {
for (size_t clover_calls = clover_count(); clover_calls; clover_calls--) {
${body}
clover_end_answer();
}
}
return 0;
}
`;
}

/** What messages of the compiler call the part after the file. */
export const ownName = "clover-try";
