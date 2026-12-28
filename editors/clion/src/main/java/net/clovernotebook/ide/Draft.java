package net.clovernotebook.ide;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import net.clovernotebook.ide.Notebook.Cell;
import net.clovernotebook.ide.Notebook.Kind;

/**
 * The program of a notebook while the user types, with all of its cells. Those that ran come first,
 * because a cell can use what they declare, wherever they are.
 */
final class Draft {
  final String source;
  private final List<Integer> order;
  private final List<Cell> cells;
  private final String extension;

  private Draft(String source, List<Integer> order, List<Cell> cells, String extension) {
    this.source = source;
    this.order = order;
    this.cells = cells;
    this.extension = extension;
  }

  static Draft of(List<Cell> cells, List<Plan.Step> history, boolean topToBottom, boolean cpp)
      throws Plan.Refused {
    var order = new ArrayList<Integer>();
    if (!topToBottom)
      for (var step : history)
        for (var i = 0; i < cells.size(); i++)
          if (cells.get(i).id().equals(step.id()) && !order.contains(i)) order.add(i);
    for (var i = 0; i < cells.size(); i++) if (!order.contains(i)) order.add(i);
    order.removeIf(i -> cells.get(i).kind() == Kind.MARKDOWN);
    var plan = Plan.of(order.stream().map(cells::get).toList(), -1, List.of(), true, cpp, false);
    return new Draft(plan.source(), order, cells, cpp ? "cpp" : "c");
  }

  record Place(int line, int column) {}

  /** Where a place in a cell is in the program. Lines and columns start at 0. */
  Place place(int cell, int offset) {
    var before = cells.get(cell).source().substring(0, offset).split("\n", -1);
    var line = before.length - 1;
    var name = "\"cell-" + (order.indexOf(cell) + 1) + "." + extension + "\"";
    // A line with #include is outside of main, below a mark of its own.
    var own = cells.get(cell).kind() == Kind.CODE ? find("#line " + (line + 1) + " " + name) : -1;
    if (own >= 0 && Plan.isInclude(cells.get(cell).source().split("\n", -1)[line]))
      return new Place(own + 1, before[line].length());
    var start = source.lastIndexOf("#line 1 " + name);
    return new Place(lineOf(start) + 1 + line, before[line].length());
  }

  private int find(String mark) {
    var at = source.indexOf(mark + "\n");
    return at < 0 ? -1 : lineOf(at);
  }

  private int lineOf(int offset) {
    return (int) source.substring(0, offset).chars().filter(c -> c == '\n').count();
  }

  private static final Pattern NUMBER = Pattern.compile("\\d+");

  /** The problems with the cells that they are in, instead of the order here. */
  List<Problem> inCells(List<Problem> problems) {
    return problems.stream()
        .map(
            problem -> {
              if (problem.cell() < 0 || problem.cell() >= order.size()) return problem;
              int cell = order.get(problem.cell());
              return new Problem(
                  cell,
                  NUMBER.matcher(problem.file()).replaceFirst(String.valueOf(cell + 1)),
                  problem.line(),
                  problem.column(),
                  problem.severity(),
                  problem.message());
            })
        .toList();
  }
}
