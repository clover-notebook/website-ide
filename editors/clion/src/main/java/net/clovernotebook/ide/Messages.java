package net.clovernotebook.ide;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HexFormat;
import java.util.function.Consumer;

/**
 * Divides what a program writes into its own text and our messages. editors/cells/README.md
 * describes them.
 */
final class Messages {
  record Message(String name, String[] values) {
    /** Null for NULL in C. */
    String text(int at) {
      return values[at].equals("-")
          ? null
          : new String(HexFormat.of().parseHex(values[at]), StandardCharsets.UTF_8);
    }

    double number(int at) {
      return switch (values[at].replace("-", "").toLowerCase(java.util.Locale.ROOT)) {
        case "inf" -> values[at].startsWith("-") ? Double.NEGATIVE_INFINITY : 1 / 0.0;
        case "nan", "nan(ind)" -> Double.NaN;
        default -> Double.parseDouble(values[at]);
      };
    }

    ByteBuffer bytes(int at) {
      return ByteBuffer.wrap(Base64.getDecoder().decode(values[at]))
          .order(ByteOrder.nativeOrder());
    }
  }

  private static final char END = '\7';
  private static final int LONGEST = 128 << 20;

  private final String opening;
  private final Consumer<String> onText;
  private final Consumer<Message> onMessage;
  // Of a message that is not complete yet, or null outside of one.
  private StringBuilder inside;
  private String rest = "";

  Messages(String token, Consumer<String> onText, Consumer<Message> onMessage) {
    opening = "\u001b]" + token + ";";
    this.onText = onText;
    this.onMessage = onMessage;
  }

  void read(String more) {
    var text = rest + more;
    rest = "";
    while (!text.isEmpty()) {
      if (inside != null) {
        var at = text.indexOf(END);
        inside.append(text, 0, at < 0 ? text.length() : at);
        if (inside.length() > LONGEST) throw new Charts.Refused("The program sent too much at once.");
        if (at < 0) return;
        var parts = inside.toString().split(";", 2);
        inside = null;
        onMessage.accept(
            new Message(parts[0], parts.length > 1 ? parts[1].split(";", -1) : new String[0]));
        text = text.substring(at + 1);
        continue;
      }
      var at = text.indexOf(opening);
      if (at >= 0) {
        if (at > 0) onText.accept(text.substring(0, at));
        inside = new StringBuilder();
        text = text.substring(at + opening.length());
        continue;
      }
      // The start of a message can be cut in two.
      var kept = Math.min(opening.length() - 1, text.length());
      while (kept > 0 && !opening.startsWith(text.substring(text.length() - kept))) kept--;
      if (text.length() > kept) onText.accept(text.substring(0, text.length() - kept));
      rest = text.substring(text.length() - kept);
      return;
    }
  }

  void end() {
    if (!rest.isEmpty()) onText.accept(rest);
    rest = "";
  }
}
