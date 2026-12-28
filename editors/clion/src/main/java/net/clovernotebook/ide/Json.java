package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/** Writes JSON exactly as Clover Notebook does, so that saving a notebook changes nothing else. */
final class Json {
  private Json() {}

  static String write(JsonElement value) {
    var text = new StringBuilder();
    write(text, value, "\n", false);
    return text.append('\n').toString();
  }

  /** A number as JavaScript writes it: 1 and not 1.0. */
  static String number(double value) {
    if (value == Math.rint(value) && Math.abs(value) < 1e15) return Long.toString((long) value);
    return Double.toString(value).replace("E-", "e-").replace("E", "e+").replaceFirst("\\.0e", "e");
  }

  // `line` starts a new line at this depth. The values of a chart stay on one.
  private static void write(StringBuilder text, JsonElement value, String line, boolean compact) {
    var inner = line + "  ";
    switch (value) {
      case JsonObject object -> {
        if (object.isEmpty()) {
          text.append("{}");
          return;
        }
        var separator = "{";
        for (var entry : object.entrySet()) {
          text.append(separator).append(inner);
          string(text, entry.getKey());
          text.append(": ");
          write(text, entry.getValue(), inner, entry.getKey().equals("values"));
          separator = ",";
        }
        text.append(line).append('}');
      }
      case JsonArray array -> {
        if (array.isEmpty()) {
          text.append("[]");
          return;
        }
        var separator = "[";
        for (var item : array) {
          text.append(separator);
          if (!compact) text.append(inner);
          write(text, item, inner, false);
          separator = ",";
        }
        if (!compact) text.append(line);
        text.append(']');
      }
      default -> {
        if (value.isJsonPrimitive() && value.getAsJsonPrimitive().isString())
          string(text, value.getAsString());
        else if (value.isJsonPrimitive() && value.getAsJsonPrimitive().isNumber())
          text.append(number(value.getAsDouble()));
        else text.append(value);
      }
    }
  }

  private static void string(StringBuilder text, String value) {
    text.append('"');
    for (var i = 0; i < value.length(); i++) {
      var c = value.charAt(i);
      switch (c) {
        case '"' -> text.append("\\\"");
        case '\\' -> text.append("\\\\");
        case '\n' -> text.append("\\n");
        case '\r' -> text.append("\\r");
        case '\t' -> text.append("\\t");
        case '\b' -> text.append("\\b");
        case '\f' -> text.append("\\f");
        default -> {
          var alone =
              Character.isHighSurrogate(c)
                  ? i + 1 == value.length() || !Character.isLowSurrogate(value.charAt(i + 1))
                  : Character.isLowSurrogate(c)
                      && (i == 0 || !Character.isHighSurrogate(value.charAt(i - 1)));
          if (c < ' ' || alone) text.append(String.format("\\u%04x", (int) c));
          else text.append(c);
        }
      }
    }
    text.append('"');
  }
}
