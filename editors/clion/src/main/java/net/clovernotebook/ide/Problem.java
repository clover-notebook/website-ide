package net.clovernotebook.ide;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** A message of the compiler. `cell` is -1 if it is about another file. Lines count from 1. */
record Problem(int cell, String file, int line, int column, Severity severity, String message) {
  enum Severity {
    ERROR,
    WARNING,
    NOTE
  }

  private static final Pattern PLACE =
      Pattern.compile("^(.+?):(\\d+):(\\d+): (?:fatal )?(error|warning|note): (.*)$");
  private static final Pattern CELL = Pattern.compile("(?:^|.*[/\\\\])cell-(\\d+)\\.(?:c|cpp)$");
  private static final Pattern OUTSIDE =
      Pattern.compile(
          "^(function definition is not allowed here"
              + "|a function-definition is not allowed here"
              + "|(templates|namespaces) can only be (declared|defined) in"
              + "|a template declaration cannot appear at block scope"
              + "|[‘']namespace[’'] definition is not allowed here"
              + "|templates cannot be declared inside of a local class)");

  static List<Problem> read(String output) {
    var problems = new ArrayList<Problem>();
    for (var line : output.split("\\R")) {
      var match = PLACE.matcher(line);
      if (!match.matches()) continue;
      var cell = CELL.matcher(match.group(1));
      var message = match.group(5);
      problems.add(
          new Problem(
              cell.matches() ? Integer.parseInt(cell.group(1)) - 1 : -1,
              match.group(1),
              Integer.parseInt(match.group(2)),
              Integer.parseInt(match.group(3)),
              Severity.valueOf(match.group(4).toUpperCase(java.util.Locale.ROOT)),
              message));
    }
    return problems;
  }

  /** What to do about it, or null. */
  String hint() {
    return cell >= 0 && OUTSIDE.matcher(message).find()
        ? "A code cell runs inside main. Put functions, templates and namespaces in a Declarations"
            + " cell."
        : null;
  }
}
