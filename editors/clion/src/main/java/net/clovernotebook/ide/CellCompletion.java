package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.intellij.codeInsight.AutoPopupController;
import com.intellij.codeInsight.completion.CompletionContributor;
import com.intellij.codeInsight.completion.CompletionParameters;
import com.intellij.codeInsight.completion.CompletionResultSet;
import com.intellij.codeInsight.completion.InsertionContext;
import com.intellij.codeInsight.completion.PrioritizedLookupElement;
import com.intellij.codeInsight.lookup.LookupElement;
import com.intellij.codeInsight.lookup.LookupElementBuilder;
import com.intellij.icons.AllIcons;
import com.intellij.util.PlatformIcons;
import javax.swing.Icon;
import org.jetbrains.annotations.NotNull;

/** Suggestions in the cells of a notebook. */
public final class CellCompletion extends CompletionContributor {
  @Override
  public void fillCompletionVariants(
      @NotNull CompletionParameters parameters, @NotNull CompletionResultSet result) {
    var document = parameters.getEditor().getDocument();
    if (document.getUserData(CellView.KEY) == null) return;
    // CLion itself only knows this cell.
    result.stopHere();
    var text = parameters.getOriginalFile().getText();
    var offset = parameters.getOffset();
    if (offset > text.length()) return;
    var start = offset;
    while (start > 0 && isPartOfName(text.charAt(start - 1))) start--;
    var line = text.substring(text.lastIndexOf('\n', offset - 1) + 1, offset);
    // A number is no name, and a comment is no code.
    if (start < offset && Character.isDigit(text.charAt(start)) || line.contains("//")) return;
    var isHeader = line.matches("\\s*#\\s*include\\s*[<\"].*");
    if (isHeader)
      start = offset - line.length() + Math.max(line.lastIndexOf('/'),
          Math.max(line.lastIndexOf('<'), line.indexOf('"'))) + 1;
    var before = text.substring(0, start).stripTrailing();
    var isMember = before.endsWith(".") || before.endsWith("->") || before.endsWith("::");
    if (start == offset && !isMember && !isHeader && parameters.isAutoPopup()) return;
    var answer = Typing.ask("textDocument/completion", document, text, offset);
    if (answer == null) return;
    var items =
        answer.isJsonArray() ? answer.getAsJsonArray() : answer.getAsJsonObject().getAsJsonArray("items");
    var matching = result.withPrefixMatcher(text.substring(start, offset));
    var rank = 0;
    for (var item : items) matching.addElement(element(item.getAsJsonObject(), rank--));
    // clangd leaves some out, and knows better ones once there is more to go by.
    if (answer.isJsonObject() && answer.getAsJsonObject().get("isIncomplete").getAsBoolean())
      matching.restartCompletionOnAnyPrefixChange();
  }

  private static boolean isPartOfName(char c) {
    return Character.isJavaIdentifierPart(c) && c != '$';
  }

  private static LookupElement element(JsonObject item, int rank) {
    var written =
        item.has("textEdit")
            ? item.getAsJsonObject("textEdit").get("newText").getAsString()
            : item.has("insertText")
                ? item.get("insertText").getAsString()
                : item.get("label").getAsString().strip();
    var name = item.has("filterText") ? item.get("filterText").getAsString() : written;
    // The label is the name and the parameters, after a sign for names with a new header.
    var label = item.get("label").getAsString().replaceFirst("^[\\s•]+", "");
    var tail = label.startsWith(name) ? label.substring(name.length()) : "";
    var kind = item.has("kind") ? item.get("kind").getAsInt() : 1;
    var isFunction = tail.startsWith("(");
    var element =
        LookupElementBuilder.create(item, written.replaceFirst("\\(.*", ""))
            .withPresentableText(name)
            .withTailText(tail, true)
            .withTypeText(item.has("detail") ? item.get("detail").getAsString().lines().findFirst().orElse("") : "")
            .withIcon(icon(kind))
            .withInsertHandler((context, chosen) -> insert(context, item, isFunction, tail));
    return PrioritizedLookupElement.withPriority(element, rank);
  }

  private static void insert(
      InsertionContext context, JsonObject item, boolean isFunction, String tail) {
    var document = context.getDocument();
    var caret = context.getEditor().getCaretModel();
    var end = context.getTailOffset();
    if (isFunction) {
      if (!document.getText().startsWith("(", end)) {
        document.insertString(end, "()");
        caret.moveToOffset(end + (tail.startsWith("()") ? 2 : 1));
      } else caret.moveToOffset(end + 1);
      if (!tail.startsWith("()"))
        AutoPopupController.getInstance(context.getProject())
            .autoPopupParameterInfo(context.getEditor(), null);
    }
    if (!(item.get("additionalTextEdits") instanceof JsonArray edits)) return;
    // The place is one in the whole program. In the notebook, the cell gets its header.
    for (var edit : edits) {
      var line = edit.getAsJsonObject().get("newText").getAsString().strip();
      if (line.startsWith("#include") && !document.getText().contains(line))
        document.insertString(0, line + "\n");
    }
  }

  // The numbers are those of the protocol.
  private static Icon icon(int kind) {
    return switch (kind) {
      case 2, 4 -> AllIcons.Nodes.Method;
      case 3 -> AllIcons.Nodes.Function;
      case 5, 10 -> AllIcons.Nodes.Field;
      case 6 -> AllIcons.Nodes.Variable;
      case 7, 22 -> AllIcons.Nodes.Class;
      case 8 -> AllIcons.Nodes.Interface;
      case 9 -> AllIcons.Nodes.Package;
      case 13 -> AllIcons.Nodes.Enum;
      case 20, 21 -> AllIcons.Nodes.Constant;
      case 17 -> AllIcons.FileTypes.Text;
      case 19 -> PlatformIcons.FOLDER_ICON;
      case 25 -> AllIcons.Nodes.Type;
      default -> null;
    };
  }
}
