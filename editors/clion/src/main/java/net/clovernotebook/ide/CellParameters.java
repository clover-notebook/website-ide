package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.intellij.lang.parameterInfo.CreateParameterInfoContext;
import com.intellij.lang.parameterInfo.ParameterInfoHandler;
import com.intellij.lang.parameterInfo.ParameterInfoUIContext;
import com.intellij.lang.parameterInfo.UpdateParameterInfoContext;
import com.intellij.psi.PsiElement;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/** The parameters of the function whose arguments the user writes. */
public final class CellParameters
    implements ParameterInfoHandler<PsiElement, CellParameters.Signature> {
  /** The second part is the place of each parameter in the text. */
  public record Signature(String text, int[][] parameters) {}

  @Override
  public @Nullable PsiElement findElementForParameterInfo(
      @NotNull CreateParameterInfoContext context) {
    var document = context.getEditor().getDocument();
    if (document.getUserData(CellView.KEY) == null) return null;
    var text = document.getImmutableCharSequence().toString();
    var start = call(text, context.getOffset());
    if (start < 0) return null;
    var answer = Typing.ask("textDocument/signatureHelp", document, text, context.getOffset());
    if (answer == null) return null;
    var list = answer.getAsJsonObject().getAsJsonArray("signatures");
    if (list.isEmpty()) return null;
    var items = new Object[list.size()];
    for (var i = 0; i < items.length; i++) items[i] = signature(list.get(i).getAsJsonObject());
    context.setItemsToShow(items);
    return context.getFile().findElementAt(start);
  }

  private static Signature signature(JsonObject said) {
    var text = said.get("label").getAsString();
    var parameters = said.getAsJsonArray("parameters");
    var places = new int[parameters == null ? 0 : parameters.size()][];
    var from = text.indexOf('(') + 1;
    for (var i = 0; i < places.length; i++) {
      var label = parameters.get(i).getAsJsonObject().get("label");
      if (label instanceof JsonArray place)
        places[i] = new int[] {place.get(0).getAsInt(), place.get(1).getAsInt()};
      else {
        var at = Math.max(from, text.indexOf(label.getAsString(), from));
        places[i] = new int[] {at, Math.min(text.length(), at + label.getAsString().length())};
      }
      from = places[i][1];
    }
    return new Signature(text, places);
  }

  /** The place of the bracket whose inside this is, or -1. */
  static int call(String text, int offset) {
    var depth = 0;
    for (var i = Math.min(offset, text.length()) - 1; i >= 0; i--)
      switch (text.charAt(i)) {
        case ')', '}', ']' -> depth++;
        case '{', '[' -> depth--;
        case '(' -> {
          if (depth-- == 0) return i;
        }
        case ';' -> {
          if (depth == 0) return -1;
        }
        default -> {}
      }
    return -1;
  }

  /** How many arguments are complete before this place. */
  static int argument(String text, int start, int offset) {
    var depth = 0;
    var count = 0;
    var quote = '\0';
    for (var i = start + 1; i < Math.min(offset, text.length()); i++) {
      var c = text.charAt(i);
      if (quote != 0) {
        if (c == '\\') i++;
        else if (c == quote) quote = 0;
      } else if (c == '"' || c == '\'') quote = c;
      else if ("([{".indexOf(c) >= 0) depth++;
      else if (")]}".indexOf(c) >= 0) depth--;
      else if (c == ',' && depth == 0) count++;
    }
    return count;
  }

  @Override
  public void showParameterInfo(
      @NotNull PsiElement element, @NotNull CreateParameterInfoContext context) {
    context.showHint(element, element.getTextRange().getStartOffset() + 1, this);
  }

  @Override
  public @Nullable PsiElement findElementForUpdatingParameterInfo(
      @NotNull UpdateParameterInfoContext context) {
    var start = call(context.getEditor().getDocument().getText(), context.getOffset());
    return start < 0 ? null : context.getFile().findElementAt(start);
  }

  @Override
  public void updateParameterInfo(
      @NotNull PsiElement element, @NotNull UpdateParameterInfoContext context) {
    var text = context.getEditor().getDocument().getText();
    var start = call(text, context.getOffset());
    if (start != element.getTextRange().getStartOffset()) context.removeHint();
    else context.setCurrentParameter(argument(text, start, context.getOffset()));
  }

  @Override
  public void updateUI(Signature signature, @NotNull ParameterInfoUIContext context) {
    var at = context.getCurrentParameterIndex();
    var places = signature.parameters();
    // Such as printf, whose last parameter takes any number of them.
    var isKnown = at >= 0 && at < places.length;
    var isOpen = signature.text().contains("...");
    context.setupUIComponentPresentation(
        signature.text(),
        isKnown ? places[at][0] : -1,
        isKnown ? places[at][1] : -1,
        !isKnown && at > 0 && !isOpen,
        false,
        false,
        context.getDefaultParameterColor());
  }
}
