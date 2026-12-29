package net.clovernotebook.ide;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.regex.Pattern;
import net.clovernotebook.ide.Notebook.Cell;
import net.clovernotebook.ide.Notebook.Kind;

/**
 * Turns cells into one program, as planNotebook in src/notebook.ts does. Both must make the same
 * program, which tests/plans.json checks.
 *
 * <p>`indices` says where each step is in the notebook, or -1. The first `replay` steps ran before.
 */
record Plan(List<Step> steps, List<Integer> indices, int replay, String source) {
  /** A cell as it ran. */
  record Step(String id, Kind kind, String source) {}

  /** A message for the user. */
  static final class Refused extends Exception {
    Refused(String message) {
      super(message);
    }
  }

  private static final int MOST_STEPS = 512;
  private static final Pattern INCLUDE = Pattern.compile("^\\s*#\\s*include\\s*[<\"]");

  static boolean isInclude(String line) {
    return INCLUDE.matcher(line).find();
  }

  /** `selected` is -1 for all cells. */
  static Plan of(
      List<Cell> cells,
      int selected,
      List<Step> history,
      boolean topToBottom,
      boolean cpp,
      boolean livesOn)
      throws Refused {
    var previous = selected < 0 || topToBottom ? List.<Step>of() : history;
    var steps = new ArrayList<>(previous);
    for (var i = 0; i < cells.size(); i++) {
      var cell = cells.get(i);
      if (cell.kind() == Kind.MARKDOWN) continue;
      if (selected < 0 || (topToBottom ? i <= selected : i == selected))
        steps.add(new Step(cell.id(), cell.kind(), cell.source()));
    }
    if (steps.size() == previous.size()
        || (selected >= 0 && cells.get(selected).kind() == Kind.MARKDOWN))
      throw new Refused("Select a Code or Declarations cell to run.");
    if (steps.size() > MOST_STEPS
        || steps.stream().mapToLong(step -> step.source().length()).sum() > 8 << 20)
      throw new Refused("Notebook session full. Restart the session or use Run All.");

    var positions = new HashMap<String, Integer>();
    for (var i = 0; i < cells.size(); i++) positions.put(cells.get(i).id(), i);
    var indices = new ArrayList<Integer>();
    var names = new ArrayList<String>();
    var extension = cpp ? "cpp" : "c";
    for (var i = 0; i < steps.size(); i++) {
      var step = steps.get(i);
      int index = positions.getOrDefault(step.id(), -1);
      indices.add(index);
      var cell = index < 0 ? null : cells.get(index);
      var same =
          cell != null && cell.source().equals(step.source()) && cell.kind() == step.kind();
      names.add((same ? "cell-" + (index + 1) : "execution-" + (i + 1)) + "." + extension);
    }
    return new Plan(steps, indices, previous.size(), program(steps, names, cpp, livesOn));
  }

  private static String program(
      List<Step> steps, List<String> names, boolean cpp, boolean livesOn) {
    var boundary =
        "__attribute__((import_module(\"clover\"), import_name(\"cell\"))) void clover_cell(int);";
    var start =
        new ArrayList<>(
            cpp
                ? List.of("#include <cstdio>", "#include <iostream>", "extern \"C\" " + boundary)
                : List.of("#include <stdio.h>", boundary));
    var body =
        new ArrayList<>(List.of("int main(int argc, char **argv) {", "(void)argc; (void)argv;"));
    // One definition per Declarations cell: the latest, where the first one was.
    var latest = new HashMap<String, Integer>();
    for (var i = 0; i < steps.size(); i++)
      if (steps.get(i).kind() == Kind.DECLARATIONS) latest.put(steps.get(i).id(), i);
    var written = new HashSet<String>();
    var scopes = 0;
    for (var i = 0; i < steps.size(); i++) {
      var step = steps.get(i);
      body.add(mark(i, cpp));
      if (step.kind() == Kind.DECLARATIONS) {
        if (!written.add(step.id())) continue;
        int at = latest.get(step.id());
        start.add("#line 1 \"" + names.get(at) + "\"");
        start.add(steps.get(at).source());
        continue;
      }
      body.add("{");
      body.add("#line 1 \"" + names.get(i) + "\"");
      var lines = step.source().split("\n", -1);
      for (var j = 0; j < lines.length; j++) {
        if (INCLUDE.matcher(lines[j]).find()) {
          start.add("#line " + (j + 1) + " \"" + names.get(i) + "\"");
          start.add(lines[j]);
          lines[j] = "";
        }
      }
      body.addAll(Arrays.asList(lines));
      // The next steps are inside of this scope, so that they see its variables.
      scopes++;
    }
    var close = "}".repeat(scopes);
    var last = mark(steps.size(), cpp);
    // Objects that live on for the next cell are destroyed after the last mark,
    // where nothing shows anymore.
    var end = cpp && livesOn ? List.of(last, close) : List.of(close, last);
    start.addAll(body);
    start.addAll(end);
    start.addAll(List.of("return 0;", "}", ""));
    return String.join("\n", start);
  }

  private static String mark(int index, boolean cpp) {
    return (cpp ? "std::cout.flush(); " : "") + "fflush(NULL); clover_cell(" + index + ");";
  }
}
