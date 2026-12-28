package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.intellij.openapi.editor.colors.EditorColorsManager;
import com.intellij.ui.ColorUtil;
import com.intellij.ui.JBColor;
import com.intellij.ui.scale.JBUIScale;
import com.intellij.util.ui.JBUI;
import com.intellij.util.ui.UIUtil;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Font;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.LinearGradientPaint;
import java.awt.Point;
import java.awt.RenderingHints;
import java.awt.event.MouseEvent;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Line2D;
import java.awt.geom.Path2D;
import java.awt.geom.Rectangle2D;
import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.List;
import javax.swing.JPanel;
import javax.swing.ToolTipManager;

/**
 * Draws a chart of plot.h. It follows plot/chart.js in clover-libraries, which draws the same chart
 * everywhere else, so change both together.
 */
final class ChartView extends JPanel {
  private static final Color[] COLORS = {
    new Color(0x5bdeb0), new Color(0xab94ff), new Color(0xf9af68), new Color(0x66bdfa),
    new Color(0xf57fa2), new Color(0xe6d764), new Color(0x6cdfeb), new Color(0xfd886d)
  };
  private static final Color NEGATIVE = COLORS[7];
  private static final JBColor ACCENT = new JBColor(0x00835d, 0x0ae2a2);
  // Keeps the longest bar away from the edge of the chart.
  private static final double HEADROOM = 1.06;

  record Name(String text, Color color) {}

  private record Series(String name, double[][] points, Double[] values) {}

  private record Bin(double from, double to, int[] counts) {}

  private record Range(double from, double to) {
    double share(double n) {
      return (n / 2 - from / 2) / (to / 2 - from / 2);
    }

    double value(double part) {
      return from * (1 - part) + to * part;
    }

    static Range of(double[] values) {
      var from = Double.POSITIVE_INFINITY;
      var to = Double.NEGATIVE_INFINITY;
      for (var value : values) {
        from = Math.min(from, value);
        to = Math.max(to, value);
      }
      if (from > to) return new Range(0, 1);
      return from == to ? new Range(from - 1, to + 1) : new Range(from, to);
    }
  }

  private final String kind;
  private final String title;
  private final String xName;
  private final String yName;
  private final List<Series> series = new ArrayList<>();
  private List<String> labels = List.of();
  private List<Bin> bins = List.of();
  private int columns = 1;
  private Range x;
  private Range y;
  private Point pointer;

  // The place of the chart inside of the component.
  private double left, right, top, bottom;

  /** All charts in the output of a cell. */
  static List<ChartView> of(JsonObject output) {
    var all = new ArrayList<ChartView>();
    if (output.get("series") instanceof JsonArray series && !series.isEmpty()) {
      var chart = new JsonObject();
      chart.addProperty("kind", "lines");
      chart.add("series", series);
      all.add(new ChartView(chart));
    }
    if (output.get("charts") instanceof JsonArray charts)
      for (var chart : charts) all.add(new ChartView(chart.getAsJsonObject()));
    return all;
  }

  private ChartView(JsonObject chart) {
    setOpaque(false);
    kind = chart.get("kind").getAsString();
    title = text(chart, "title");
    xName = text(chart, "x");
    yName = text(chart, "y");
    if (kind.equals("heatmap")) {
      series.add(new Series(text(chart, "name"), null, values(chart)));
      columns = chart.get("columns").getAsInt();
    } else
      for (var item : chart.getAsJsonArray("series")) {
        var one = item.getAsJsonObject();
        series.add(
            new Series(
                text(one, "name"),
                one.has("points") ? points(one.getAsJsonArray("points")) : null,
                one.has("values") ? values(one) : null));
      }
    if (chart.get("labels") instanceof JsonArray list) {
      labels = new ArrayList<>();
      for (var label : list) labels.add(label.getAsString());
    }
    measure(chart.has("bins") ? chart.get("bins").getAsInt() : 0);
    enableEvents(MouseEvent.MOUSE_EVENT_MASK | MouseEvent.MOUSE_MOTION_EVENT_MASK);
    ToolTipManager.sharedInstance().registerComponent(this);
    getAccessibleContext().setAccessibleName(describe());
  }

  private String describe() {
    var names = String.join(", ", series.stream().map(Series::name).toList());
    var what =
        switch (kind) {
          case "bars" -> "Bar chart of ";
          case "histogram" -> "Histogram of ";
          case "heatmap" -> "Heatmap of ";
          default -> "Line plot of ";
        };
    return (title.isEmpty() ? "" : title + ". ") + what + names;
  }

  private static String text(JsonObject object, String name) {
    return object.has(name) ? object.get(name).getAsString() : "";
  }

  private static double[][] points(JsonArray list) {
    var points = new double[list.size()][];
    for (var i = 0; i < points.length; i++) {
      var point = list.get(i).getAsJsonArray();
      points[i] = new double[] {point.get(0).getAsDouble(), point.get(1).getAsDouble()};
    }
    return points;
  }

  private static Double[] values(JsonObject object) {
    var list = object.getAsJsonArray("values");
    var values = new Double[list.size()];
    for (var i = 0; i < values.length; i++)
      values[i] = list.get(i).isJsonNull() ? null : list.get(i).getAsDouble();
    return values;
  }

  private double[] allValues() {
    return series.stream()
        .flatMap(one -> java.util.Arrays.stream(one.values()))
        .filter(java.util.Objects::nonNull)
        .mapToDouble(Double::doubleValue)
        .toArray();
  }

  private void measure(int chosenBins) {
    switch (kind) {
      case "heatmap" -> {
        x = new Range(0, columns);
        y = new Range(0, (double) series.getFirst().values().length / columns);
      }
      case "bars" -> {
        // Bars compare lengths, so they always start at zero.
        var heights = allValues();
        var withZero = java.util.Arrays.copyOf(heights, heights.length + 1);
        var range = Range.of(withZero);
        var from = java.util.Arrays.stream(heights).allMatch(n -> n == 0) ? 0 : range.from();
        x = new Range(0, labels.size());
        y = new Range(from * HEADROOM, range.to() * HEADROOM);
      }
      case "histogram" -> {
        bins = histogram(chosenBins);
        x =
            bins.isEmpty()
                ? new Range(0, 1)
                : new Range(bins.getFirst().from(), bins.getLast().to());
        var highest =
            bins.stream().flatMapToInt(bin -> java.util.Arrays.stream(bin.counts())).max();
        y = new Range(0, Math.max(1, highest.orElse(1)) * HEADROOM);
      }
      default -> {
        var all = series.stream().flatMap(one -> java.util.Arrays.stream(one.points())).toList();
        x = Range.of(all.stream().mapToDouble(point -> point[0]).toArray());
        y = Range.of(all.stream().mapToDouble(point -> point[1]).toArray());
      }
    }
  }

  // Shared bins for every series, so their counts can be compared.
  private List<Bin> histogram(int count) {
    var values = allValues();
    if (values.length == 0) return List.of();
    var range = Range.of(values);
    List<Double> edges = new ArrayList<>();
    if (count == 0) {
      var longest = series.stream().mapToInt(one -> one.values().length).max().orElse(0);
      edges = ticks(range, Math.min(40, Math.max(5, Math.sqrt(longest))));
      // Numbers that hardly differ have no round limits between them.
      if (edges.size() < 2 || edges.get(0).equals(edges.get(1))) count = 10;
    }
    if (count > 0) {
      edges = new ArrayList<>();
      for (var i = 0; i <= count; i++) edges.add(range.value((double) i / count));
    } else {
      var step = edges.get(1) - edges.get(0);
      if (edges.getFirst() > range.from())
        edges.addFirst(Math.max(-Double.MAX_VALUE, edges.getFirst() - step));
      if (edges.getLast() < range.to())
        edges.addLast(Math.min(Double.MAX_VALUE, edges.getLast() + step));
    }
    var made = new ArrayList<Bin>();
    for (var i = 0; i + 1 < edges.size(); i++)
      made.add(new Bin(edges.get(i), edges.get(i + 1), new int[series.size()]));
    var whole = new Range(edges.getFirst(), edges.getLast());
    for (var i = 0; i < series.size(); i++)
      for (var value : series.get(i).values()) {
        var bin = (int) Math.floor(whole.share(value) * made.size());
        made.get(Math.clamp(bin, 0, made.size() - 1)).counts()[i]++;
      }
    return made;
  }

  private static List<Double> ticks(Range range, double count) {
    // Halves, because the whole range can be more than a number holds.
    var raw = (range.to() / 2 - range.from() / 2) / count * 2;
    var unit = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = 10 * unit;
    for (var n : new double[] {1, 2, 2.5, 5, 10})
      if (n * unit >= raw) {
        step = n * unit;
        break;
      }
    var values = new ArrayList<Double>();
    for (var i = 0; i < 60; i++) {
      var n = (Math.ceil(range.from() / step - 0.002) + i) * step;
      if (!(n - range.to() <= step * 0.002)) break;
      values.add(n);
    }
    return values;
  }

  private static String pretty(double n) {
    return pretty(n, 4);
  }

  // A long number, such as 1e+12, has no room for its zeros.
  private static String pretty(double n, int digits) {
    if (n == 0 || !Double.isFinite(n)) return n == 0 ? "0" : Double.toString(n);
    var rounded = new BigDecimal(n).round(new MathContext(digits)).stripTrailingZeros();
    var size = Math.abs(rounded.doubleValue());
    if (size < 1e7 && size >= 1e-6) return rounded.toPlainString();
    var exponent = rounded.precision() - rounded.scale() - 1;
    var number = rounded.scaleByPowerOfTen(-exponent).stripTrailingZeros().toPlainString();
    return number + "e" + (exponent < 0 ? "-" : "+") + Math.abs(exponent);
  }

  @Override
  public Dimension getPreferredSize() {
    return new Dimension(JBUI.scale(620), JBUI.scale(kind.equals("heatmap") ? 300 : 270));
  }


  @Override
  protected void processMouseMotionEvent(MouseEvent event) {
    super.processMouseMotionEvent(event);
    pointer = event.getPoint();
    repaint();
  }

  @Override
  protected void processMouseEvent(MouseEvent event) {
    super.processMouseEvent(event);
    if (event.getID() == MouseEvent.MOUSE_EXITED) {
      pointer = null;
      repaint();
    }
  }

  private double toX(double n) {
    return left + x.share(n) * (right - left);
  }

  private double toY(double n) {
    // The first row of a heatmap is at the top, like a table.
    var share = kind.equals("heatmap") ? y.share(n) : 1 - y.share(n);
    return top + share * (bottom - top);
  }

  private void place() {
    // A chart as wide as a large screen is hard to read.
    var width = Math.min(getWidth(), JBUI.scale(760));
    left = JBUI.scale(44 + (yName.isEmpty() ? 0 : 20));
    right = width - JBUI.scale(kind.equals("heatmap") ? 66 : 22);
    top = JBUI.scale(14 + (title.isEmpty() ? 0 : 22));
    bottom = getHeight() - JBUI.scale(29 + (xName.isEmpty() ? 0 : 18));
  }

  /** The label, bin or cell under the pointer, or -1. */
  private int slot() {
    if (pointer == null || pointer.x < left || pointer.x > right) return -1;
    var at = x.value((pointer.x - left) / (right - left));
    return switch (kind) {
      case "bars" -> Math.clamp((int) Math.floor(at), 0, labels.size() - 1);
      case "histogram" ->
          bins.isEmpty()
              ? -1
              : Math.clamp((int) Math.floor(x.share(at) * bins.size()), 0, bins.size() - 1);
      case "heatmap" -> {
        var rows = series.getFirst().values().length / columns;
        var row = (int) Math.floor((pointer.y - top) / (bottom - top) * rows);
        yield Math.clamp(row, 0, rows - 1) * columns
            + Math.clamp((int) Math.floor(at), 0, columns - 1);
      }
      default -> -1;
    };
  }

  private double[] nearest(Series one) {
    var at = x.value((pointer.x - left) / (right - left));
    double[] best = null;
    for (var point : one.points())
      if (best == null || Math.abs(point[0] - at) < Math.abs(best[0] - at)) best = point;
    return best;
  }

  @Override
  public String getToolTipText(MouseEvent event) {
    place();
    pointer = event.getPoint();
    if (pointer.x < left || pointer.x > right) return null;
    var slot = slot();
    var head = "";
    var rows = new ArrayList<String>();
    switch (kind) {
      case "heatmap" -> {
        head = "row " + slot / columns + ", column " + slot % columns;
        rows.add(row(0, series.getFirst().values()[slot]));
      }
      case "bars" -> {
        head = labels.get(slot);
        for (var i = 0; i < series.size(); i++) rows.add(row(i, series.get(i).values()[slot]));
      }
      case "histogram" -> {
        if (slot < 0) return null;
        var bin = bins.get(slot);
        head = pretty(bin.from()) + " to " + pretty(bin.to());
        for (var i = 0; i < series.size(); i++) rows.add(row(i, (double) bin.counts()[i]));
      }
      default -> {
        for (var i = 0; i < series.size(); i++) {
          var point = nearest(series.get(i));
          if (point == null) continue;
          if (head.isEmpty()) head = "x = " + pretty(point[0]);
          rows.add(row(i, point[1]));
        }
      }
    }
    return rows.isEmpty()
        ? null
        : "<html><b>" + escape(head) + "</b><br>" + String.join("<br>", rows) + "</html>";
  }

  private String row(int index, Double value) {
    return escape(series.get(index).name())
        + ": "
        + (value == null ? "no value" : pretty(value));
  }

  private static String escape(String text) {
    return com.intellij.openapi.util.text.StringUtil.escapeXmlEntities(text);
  }

  @Override
  protected void paintComponent(Graphics graphics) {
    place();
    var g = (Graphics2D) graphics.create();
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
    g.setRenderingHint(
        RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    g.setFont(JBUI.Fonts.smallFont());
    titles(g);
    axes(g);
    switch (kind) {
      case "heatmap" -> heatmap(g);
      case "lines" -> lines(g);
      default -> bars(g);
    }
    g.dispose();
  }

  private static Color edge() {
    return JBColor.border();
  }

  private static Color muted() {
    return UIUtil.getContextHelpForeground();
  }

  /** `align` is 0 for the left end at x, 0.5 for the middle and 1 for the right end. */
  private static void text(Graphics2D g, String text, double x, double y, double align, double room) {
    var metrics = g.getFontMetrics();
    var shown = text;
    while (shown.length() > 1 && metrics.stringWidth(shown) > room)
      shown = shown.substring(0, shown.length() - (shown.endsWith("…") ? 2 : 1)) + "…";
    var width = metrics.stringWidth(shown);
    g.drawString(
        shown,
        (float) (x - width * align),
        (float) (y + (metrics.getAscent() - metrics.getDescent()) / 2.0));
  }

  private void titles(Graphics2D g) {
    var middle = (left + right) / 2;
    if (!title.isEmpty()) {
      var font = g.getFont();
      g.setFont(JBUI.Fonts.label().deriveFont(Font.BOLD));
      g.setColor(UIUtil.getLabelForeground());
      text(g, title, middle, JBUI.scale(14), 0.5, right - left);
      g.setFont(font);
    }
    g.setColor(UIUtil.getLabelForeground());
    if (!xName.isEmpty()) text(g, xName, middle, getHeight() - JBUI.scale(9), 0.5, right - left);
    if (!yName.isEmpty()) {
      var turned = (Graphics2D) g.create();
      turned.translate(JBUI.scale(10), (top + bottom) / 2);
      turned.rotate(-Math.PI / 2);
      text(turned, yName, 0, 0, 0.5, bottom - top);
      turned.dispose();
    }
  }

  private void axes(Graphics2D g) {
    var below = bottom + JBUI.scale(17);
    if (kind.equals("bars")) {
      var room = (right - left) / labels.size();
      // Leave labels out rather than squeezing them until nobody can read them.
      var step = (int) Math.ceil(JBUI.scale(26) / room);
      g.setColor(muted());
      for (var i = 0; i < labels.size(); i += step)
        text(g, labels.get(i), toX(i + 0.5), below, 0.5, Math.max(12, room * step - 6));
    } else {
      var heat = kind.equals("heatmap");
      var count = Math.clamp((int) (right - left) / JBUI.scale(76), 2, 10);
      for (var n : ticks(x, count)) {
        if (heat && (n != Math.rint(n) || n >= x.to())) continue;
        var at = Math.round(toX(heat ? n + 0.5 : n));
        if (!heat) line(g, edge(), at, top, at, bottom);
        g.setColor(muted());
        text(g, pretty(n), at, below, 0.5, JBUI.scale(52));
      }
    }
    var heat = kind.equals("heatmap");
    for (var n : ticks(y, Math.max(4, getHeight() / JBUI.scale(42)))) {
      if ((heat || kind.equals("histogram")) && n != Math.rint(n)) continue;
      if (heat && n >= y.to()) continue;
      var at = Math.round(toY(heat ? n + 0.5 : n));
      if (!heat)
        line(g, n == 0 ? ColorUtil.mix(edge(), muted(), 0.3) : edge(), left, at, right, at);
      g.setColor(muted());
      text(g, pretty(n), left - JBUI.scale(9), at, 1, JBUI.scale(34));
    }
  }

  private static void line(Graphics2D g, Color color, double x, double y, double x2, double y2) {
    g.setColor(color);
    g.draw(new Line2D.Double(x, y, x2, y2));
  }

  private void lines(Graphics2D g) {
    var reading = pointer != null && pointer.x >= left && pointer.x <= right;
    if (reading) {
      var stroke = g.getStroke();
      g.setStroke(new BasicStroke(1, BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER, 10, new float[] {3, 3}, 0));
      line(g, muted(), pointer.x, top, pointer.x, bottom);
      g.setStroke(stroke);
    }
    for (var i = 0; i < series.size(); i++) {
      var one = series.get(i);
      if (one.points().length == 0) continue;
      var path = new Path2D.Double();
      for (var point : one.points())
        if (path.getCurrentPoint() == null) path.moveTo(toX(point[0]), toY(point[1]));
        else path.lineTo(toX(point[0]), toY(point[1]));
      g.setColor(COLORS[i % COLORS.length]);
      var stroke = g.getStroke();
      g.setStroke(
          new BasicStroke(JBUIScale.scale(2.35f), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
      g.draw(path);
      g.setStroke(stroke);
      var mark = reading ? nearest(one) : one.points().length == 1 ? one.points()[0] : null;
      if (mark == null) continue;
      var radius = JBUI.scale(4);
      var dot =
          new Ellipse2D.Double(
              toX(mark[0]) - radius, toY(mark[1]) - radius, 2 * radius, 2 * radius);
      g.fill(dot);
      g.setColor(EditorColorsManager.getInstance().getGlobalScheme().getDefaultBackground());
      g.setStroke(new BasicStroke(JBUIScale.scale(2f)));
      g.draw(dot);
      g.setStroke(stroke);
    }
  }

  private void bars(Graphics2D g) {
    var picked = slot();
    var isHistogram = kind.equals("histogram");
    var slots = isHistogram ? bins.size() : labels.size();
    for (var i = 0; i < slots; i++) {
      var from = toX(isHistogram ? bins.get(i).from() : i);
      var to = toX(isHistogram ? bins.get(i).to() : i + 1);
      if (i == picked) {
        g.setColor(ColorUtil.withAlpha(muted(), 0.12));
        g.fill(new Rectangle2D.Double(from, top, to - from, bottom - top));
      }
      // Labels are separate things, bins touch each other.
      var margin = isHistogram ? 0 : (to - from) * 0.14;
      var width = (to - from - 2 * margin) / series.size();
      var gap = width > 6 ? 2 : width > 3 ? 1 : 0;
      for (var s = 0; s < series.size(); s++) {
        Double height =
            isHistogram ? (Double) (double) bins.get(i).counts()[s] : series.get(s).values()[i];
        if (height == null || height == 0) continue;
        var end = toY(height);
        var zero = toY(0);
        g.setColor(COLORS[s % COLORS.length]);
        g.fill(
            bar(
                from + margin + s * width + gap / 2.0,
                Math.max(0.5, width - gap),
                zero,
                end,
                Math.min(JBUI.scale(4), (width - gap) / 2)));
      }
    }
  }

  // Round at the end that is not at zero.
  private static Path2D bar(double x, double width, double zero, double end, double radius) {
    var turn = Math.max(0, Math.min(radius, Math.abs(end - zero))) * Math.signum(zero - end);
    var side = Math.abs(turn);
    var path = new Path2D.Double();
    path.moveTo(x, zero);
    path.lineTo(x, end + turn);
    path.quadTo(x, end, x + side, end);
    path.lineTo(x + width - side, end);
    path.quadTo(x + width, end, x + width, end + turn);
    path.lineTo(x + width, zero);
    path.closePath();
    return path;
  }

  private void heatmap(Graphics2D g) {
    var values = series.getFirst().values();
    var range = Range.of(allValues());
    var limit = Math.max(-range.from(), range.to());
    // Negative values get a second color, with the background at zero.
    var both = range.from() < 0 && range.to() > 0;
    var scale = both ? new Range(-limit, limit) : range;
    java.util.function.DoubleFunction<Color> color =
        n ->
            both
                ? ColorUtil.mix(edge(), n < 0 ? NEGATIVE : ACCENT, Math.abs(n) / limit)
                : ColorUtil.mix(edge(), ACCENT, range.share(n));
    var width = (right - left) / columns;
    var height = (bottom - top) * columns / values.length;
    var gap = Math.min(width, height) > 12 ? 1 : 0;
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_OFF);
    for (var i = 0; i < values.length; i++) {
      if (values[i] == null) continue;
      g.setColor(color.apply(values[i]));
      // Small cells overlap slightly, or thin lines would show between them.
      var more = gap > 0 ? -gap : 0.6;
      g.fill(
          new Rectangle2D.Double(
              left + i % columns * width,
              top + (double) (i / columns) * height,
              width + more,
              height + more));
    }
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    var picked = slot();
    if (picked >= 0) {
      g.setColor(UIUtil.getLabelForeground());
      g.setStroke(new BasicStroke(JBUIScale.scale(1.5f)));
      g.draw(
          new Rectangle2D.Double(
              left + picked % columns * width,
              top + (double) (picked / columns) * height,
              width - gap,
              height - gap));
    }
    var stops = new float[9];
    var colors = new Color[9];
    for (var i = 0; i <= 8; i++) {
      stops[i] = i / 8f;
      colors[i] = color.apply(scale.value(i / 8.0));
    }
    g.setPaint(new LinearGradientPaint(0, (float) bottom, 0, (float) top, stops, colors));
    g.fill(
        new Rectangle2D.Double(right + JBUI.scale(12), top, JBUI.scale(8), bottom - top));
    g.setColor(muted());
    var beside = right + JBUI.scale(25);
    text(g, pretty(scale.to(), 3), beside, top + JBUI.scale(5), 0, JBUI.scale(40));
    text(g, pretty(scale.from(), 3), beside, bottom - JBUI.scale(5), 0, JBUI.scale(40));
  }

  /** The names of the series and their colors. */
  List<Name> legend() {
    var all = new ArrayList<Name>();
    if (!kind.equals("heatmap"))
      for (var i = 0; i < series.size(); i++)
        all.add(new Name(series.get(i).name(), COLORS[i % COLORS.length]));
    return all;
  }
}
