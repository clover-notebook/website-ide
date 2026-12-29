package net.clovernotebook.ide;

import com.intellij.codeInsight.AutoPopupController;
import com.intellij.codeInsight.CodeInsightSettings;
import com.intellij.codeInsight.editorActions.TypedHandlerDelegate;
import com.intellij.codeInsight.editorActions.enter.EnterHandlerDelegate;
import com.intellij.openapi.actionSystem.DataContext;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.editor.Editor;
import com.intellij.openapi.editor.actionSystem.EditorActionHandler;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Ref;
import com.intellij.openapi.util.text.StringUtil;
import com.intellij.psi.PsiFile;
import org.jetbrains.annotations.NotNull;

/** Suggestions, the second half of brackets and quotes, and indentation while typing in a cell. */
public final class CellTyped extends TypedHandlerDelegate {
  private static final String OPEN = "([{\"'";
  private static final String CLOSE = ")]}\"'";

  static boolean isCell(Editor editor) {
    var view = editor.getDocument().getUserData(CellView.KEY);
    return view != null && view.kind() != Notebook.Kind.MARKDOWN;
  }

  @Override
  public @NotNull Result checkAutoPopup(
      char typed, @NotNull Project project, @NotNull Editor editor, @NotNull PsiFile file) {
    if (!isCell(editor)) return Result.CONTINUE;
    var popups = AutoPopupController.getInstance(project);
    if (Character.isJavaIdentifierPart(typed) || ".>:<\"/".indexOf(typed) >= 0)
      popups.scheduleAutoPopup(editor);
    else if (typed == '(' || typed == ',') popups.autoPopupParameterInfo(editor, null);
    else return Result.CONTINUE;
    return Result.STOP;
  }

  private static boolean pairs(char typed) {
    var settings = CodeInsightSettings.getInstance();
    return "\"'".indexOf(typed) >= 0 ? settings.AUTOINSERT_PAIR_QUOTE : settings.AUTOINSERT_PAIR_BRACKET;
  }

  /** Types over the second half that came by itself. */
  @Override
  public @NotNull Result beforeCharTyped(
      char typed,
      @NotNull Project project,
      @NotNull Editor editor,
      @NotNull PsiFile file,
      @NotNull com.intellij.openapi.fileTypes.FileType type) {
    if (!isCell(editor) || CLOSE.indexOf(typed) < 0 || !pairs(typed)) return Result.CONTINUE;
    var caret = editor.getCaretModel();
    var text = editor.getDocument().getImmutableCharSequence();
    var at = caret.getOffset();
    if (caret.getCaretCount() > 1 || editor.getSelectionModel().hasSelection()) return Result.CONTINUE;
    if (at >= text.length() || text.charAt(at) != typed || !isComplete(line(text, at), typed))
      return Result.CONTINUE;
    caret.moveToOffset(at + 1);
    return Result.STOP;
  }

  private static CharSequence line(CharSequence text, int at) {
    var start = StringUtil.lastIndexOf(text, '\n', 0, at) + 1;
    var end = StringUtil.indexOf(text, '\n', at);
    return text.subSequence(start, end < 0 ? text.length() : end);
  }

  // Whether every bracket or quote of this kind in the line has its other half.
  private static boolean isComplete(CharSequence line, char close) {
    var open = OPEN.charAt(CLOSE.indexOf(close));
    var opened = StringUtil.countChars(line, open);
    return open == close ? opened % 2 == 0 : opened <= StringUtil.countChars(line, close);
  }

  @Override
  public @NotNull Result charTyped(
      char typed, @NotNull Project project, @NotNull Editor editor, @NotNull PsiFile file) {
    if (!isCell(editor)) return Result.CONTINUE;
    var document = editor.getDocument();
    var text = document.getImmutableCharSequence();
    var at = editor.getCaretModel().getOffset();
    if (typed == '}') outdent(document, at);
    if (OPEN.indexOf(typed) < 0 || !pairs(typed) || editor.getCaretModel().getCaretCount() > 1)
      return Result.CONTINUE;
    // Only where nothing follows that it could belong to.
    if (at < text.length() && !Character.isWhitespace(text.charAt(at)) && ")]};,".indexOf(text.charAt(at)) < 0)
      return Result.CONTINUE;
    var line = line(text, at);
    var before = text.subSequence(at - (at > 1 ? 2 : 1), at).toString();
    // It's is a word, 1'000 a number and \" a part of a text.
    if (typed == '\'' && before.length() > 1 && Character.isJavaIdentifierPart(before.charAt(0))
        || before.startsWith("\\") || StringUtil.contains(line, "//")) return Result.CONTINUE;
    if ("\"'".indexOf(typed) >= 0 && StringUtil.countChars(line, typed) % 2 == 0) return Result.CONTINUE;
    document.insertString(at, String.valueOf(CLOSE.charAt(OPEN.indexOf(typed))));
    return Result.CONTINUE;
  }

  /** A bracket that is alone in its line goes below the line that opened it. */
  private static void outdent(Document document, int at) {
    var text = document.getImmutableCharSequence();
    var start = StringUtil.lastIndexOf(text, '\n', 0, at) + 1;
    if (!text.subSequence(start, at - 1).toString().isBlank()) return;
    var depth = 0;
    for (var i = at - 2; i >= 0; i--) {
      if (text.charAt(i) == '}') depth++;
      else if (text.charAt(i) == '{' && depth-- == 0) {
        document.replaceString(start, at - 1, indentation(text, i));
        return;
      }
    }
  }

  private static String indentation(CharSequence text, int at) {
    var start = StringUtil.lastIndexOf(text, '\n', 0, at) + 1;
    var end = start;
    while (end < at && (text.charAt(end) == ' ' || text.charAt(end) == '\t')) end++;
    return text.subSequence(start, end).toString();
  }

  /** A new line inside of brackets is indented once more. */
  public static final class Enter implements EnterHandlerDelegate {
    @Override
    public Result preprocessEnter(
        @NotNull PsiFile file,
        @NotNull Editor editor,
        @NotNull Ref<Integer> offset,
        @NotNull Ref<Integer> advance,
        @NotNull DataContext context,
        EditorActionHandler original) {
      if (!isCell(editor) || editor.getCaretModel().getCaretCount() > 1) return Result.Continue;
      var document = editor.getDocument();
      var text = document.getImmutableCharSequence();
      int at = offset.get();
      var end = at;
      while (end > 0 && (text.charAt(end - 1) == ' ' || text.charAt(end - 1) == '\t')) end--;
      if (end == 0 || "{([".indexOf(text.charAt(end - 1)) < 0) return Result.Continue;
      var outside = indentation(text, end - 1);
      var one = editor.getSettings().isUseTabCharacter(file.getProject())
          ? "\t"
          : " ".repeat(editor.getSettings().getTabSize(file.getProject()));
      var inside = "\n" + outside + one;
      var closes = at < text.length() && "})]".indexOf(text.charAt(at)) >= 0;
      document.insertString(at, inside + (closes ? "\n" + outside : ""));
      editor.getCaretModel().moveToOffset(at + inside.length());
      return Result.Stop;
    }
  }
}
