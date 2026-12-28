package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** A .ccnb or .cppcnb file. docs/ccnb.md describes the format. */
record Notebook(List<Cell> cells, boolean topToBottom, boolean namesCpp) {
  enum Kind {
    CODE,
    DECLARATIONS,
    MARKDOWN;

    String saved() {
      return name().toLowerCase(java.util.Locale.ROOT);
    }
  }

  /** `output` is as in the file, or null. */
  record Cell(String id, Kind kind, String source, JsonObject output) {
    Cell(Kind kind, String source, JsonObject output) {
      this(UUID.randomUUID().toString(), kind, source, output);
    }
  }

  static final int MOST_CELLS = 200;

  /** A message that says what is wrong with the file. */
  static final class Invalid extends Exception {
    Invalid(String message) {
      super(message);
    }
  }

  static Notebook read(String text) throws Invalid {
    var cells = new ArrayList<Cell>();
    // A new file is an empty notebook.
    if (text.isBlank()) return new Notebook(cells, false, false);
    JsonObject file;
    try {
      file = JsonParser.parseString(text).getAsJsonObject();
    } catch (JsonParseException | IllegalStateException error) {
      throw new Invalid("This notebook is not valid JSON.");
    }
    if (!"clover-c-notebook".equals(string(file, "format")))
      throw new Invalid("This is not a Clover Notebook file.");
    if (!file.has("version") || !file.get("version").toString().equals("1"))
      throw new Invalid("A newer version of Clover Notebook made this file. Update the plugin.");
    if (!(file.get("cells") instanceof JsonArray list)) throw new Invalid("The cells are missing.");
    if (list.size() > MOST_CELLS)
      throw new Invalid("A notebook can have up to " + MOST_CELLS + " cells.");
    for (var item : list) {
      if (!(item instanceof JsonObject cell)) throw new Invalid("A cell is not valid.");
      var source = string(cell, "source");
      var kind =
          switch (String.valueOf(string(cell, "kind"))) {
            case "code" -> Kind.CODE;
            case "declarations" -> Kind.DECLARATIONS;
            case "markdown" -> Kind.MARKDOWN;
            default -> null;
          };
      if (kind == null || source == null) throw new Invalid("A cell is not valid.");
      var output = cell.get("output") instanceof JsonObject saved ? saved : null;
      cells.add(new Cell(kind, source.replace("\r\n", "\n").replace('\r', '\n'), output));
    }
    return new Notebook(
        cells,
        "top-to-bottom".equals(string(file, "executionMode")),
        "c++".equals(string(file, "language")));
  }

  String write() {
    var file = new JsonObject();
    file.addProperty("format", "clover-c-notebook");
    file.addProperty("version", 1);
    if (topToBottom) file.addProperty("executionMode", "top-to-bottom");
    if (namesCpp) file.addProperty("language", "c++");
    var list = new JsonArray();
    for (var cell : cells) {
      var saved = new JsonObject();
      saved.addProperty("kind", cell.kind().saved());
      saved.addProperty("source", cell.source());
      if (cell.output() != null) saved.add("output", cell.output());
      list.add(saved);
    }
    file.add("cells", list);
    return Json.write(file);
  }

  private static String string(JsonObject object, String name) {
    var value = object.get(name);
    return value != null && value.isJsonPrimitive() && value.getAsJsonPrimitive().isString()
        ? value.getAsString()
        : null;
  }
}
