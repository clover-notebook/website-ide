package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import java.math.BigDecimal;
import java.math.MathContext;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Collects what plot.h draws until a cell ends, in the form of the file. It follows
 * src/runtime/chartRecorder.ts.
 */
final class Charts {
  /** Something that a program may not do. The message is for the user. */
  static final class Refused extends RuntimeException {
    Refused(String message) {
      super(message);
    }
  }

  private static final int MOST_CHARTS = 16;
  private static final int MOST_SERIES = 16;
  private static final int MOST_POINTS = 20_000;
  private static final int MOST_LABELS = 200;
  private static final int MOST_BINS = 200;
  static final int MOST_CELLS = 65_536;

  // Points outside of any chart have their own list, as in older notebooks.
  private JsonArray series = new JsonArray();
  private JsonArray charts = new JsonArray();
  private JsonObject current;
  // A chart gets its kind from its first data.
  private Map<String, String> started;
  private int bins, points, cells;

  void start(String title, String x, String y) {
    started = new LinkedHashMap<>();
    if (title != null && !title.isEmpty()) started.put("title", title);
    if (x != null && !x.isEmpty()) started.put("x", x);
    if (y != null && !y.isEmpty()) started.put("y", y);
    current = null;
    bins = 0;
  }

  void point(String name, double x, double y) {
    if (!Double.isFinite(x) || !Double.isFinite(y)) return;
    count();
    var list = started != null || is("lines") ? chart("lines") : series;
    var point = new JsonArray();
    point.add(x);
    point.add(y);
    named(list, name, "points").add(point);
  }

  void bar(String name, String label, double value) {
    if (!Double.isFinite(value)) return;
    count();
    var list = chart("bars");
    var labels = current.getAsJsonArray("labels");
    var values = named(list, name, "values");
    while (values.size() < labels.size()) values.add(JsonNull.INSTANCE);
    var index = 0;
    while (index < labels.size() && !labels.get(index).getAsString().equals(label)) index++;
    if (index == labels.size()) {
      if (index >= MOST_LABELS) throw new Refused("A bar chart can contain up to 200 labels.");
      labels.add(label);
      for (var item : list)
        item.getAsJsonObject().getAsJsonArray("values").add(JsonNull.INSTANCE);
    }
    values.set(index, new JsonPrimitive(value));
  }

  void sample(String name, double value) {
    if (!Double.isFinite(value)) return;
    count();
    named(chart("histogram"), name, "values").add(value);
  }

  void bins(double count) {
    if (count < 0 || count > MOST_BINS)
      throw new Refused("Choose 1 to 200 histogram bins, or 0 for automatic.");
    bins = (int) count;
    if (!is("histogram")) return;
    // Its place in the file is before the series.
    var list = current.remove("series");
    current.remove("bins");
    if (bins > 0) current.addProperty("bins", bins);
    current.add("series", list);
  }

  void heatmap(String name, double[] all, int columns) {
    if ((cells += all.length) > MOST_CELLS)
      throw new Refused("Heatmap limit reached (65,536 values per run).");
    add("heatmap");
    current.addProperty("name", name);
    current.addProperty("columns", columns);
    var values = new JsonArray(all.length);
    // Six digits are more than colors can show, and keep notebooks small.
    for (var n : all)
      if (Double.isFinite(n))
        values.add(new BigDecimal(n).round(new MathContext(6)).doubleValue());
      else values.add(JsonNull.INSTANCE);
    current.add("values", values);
  }

  /** Adds what was drawn since the last time to the output of a cell. */
  boolean moveTo(JsonObject output) {
    var any = !series.isEmpty() || !charts.isEmpty();
    if (!series.isEmpty()) output.add("series", series);
    if (!charts.isEmpty()) output.add("charts", charts);
    series = new JsonArray();
    charts = new JsonArray();
    current = null;
    started = null;
    bins = 0;
    return any;
  }

  private void count() {
    if (++points > MOST_POINTS)
      throw new Refused("Plot limit reached (20,000 points per run).");
  }

  private boolean is(String kind) {
    return current != null && current.get("kind").getAsString().equals(kind);
  }

  private JsonArray chart(String kind) {
    if (started != null || !is(kind)) {
      add(kind);
      if (kind.equals("bars")) current.add("labels", new JsonArray());
      if (kind.equals("histogram") && bins > 0) current.addProperty("bins", bins);
      current.add("series", new JsonArray());
    }
    return current.getAsJsonArray("series");
  }

  private void add(String kind) {
    if (charts.size() >= MOST_CHARTS)
      throw new Refused("A cell or program can show up to 16 charts.");
    current = new JsonObject();
    if (started != null) started.forEach(current::addProperty);
    started = null;
    current.addProperty("kind", kind);
    charts.add(current);
  }

  private static JsonArray named(JsonArray list, String name, String field) {
    for (var item : list)
      if (item.getAsJsonObject().get("name").getAsString().equals(name))
        return item.getAsJsonObject().getAsJsonArray(field);
    if (list.size() >= MOST_SERIES) throw new Refused("A plot can contain up to 16 series.");
    var made = new JsonObject();
    made.addProperty("name", name);
    var values = new JsonArray();
    made.add(field, values);
    list.add(made);
    return values;
  }
}
