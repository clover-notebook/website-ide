package net.clovernotebook.ide;

import com.intellij.markdown.utils.doc.DocMarkdownToHtmlConverter;
import com.intellij.model.Pointer;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.project.Project;
import com.intellij.platform.backend.documentation.DocumentationResult;
import com.intellij.platform.backend.documentation.DocumentationTarget;
import com.intellij.platform.backend.documentation.DocumentationTargetProvider;
import com.intellij.platform.backend.presentation.TargetPresentation;
import com.intellij.psi.PsiFile;
import java.util.List;
import org.jetbrains.annotations.NotNull;

/** What a name in a cell is: its type, its value and its comment. */
public final class CellHover implements DocumentationTargetProvider {
  @Override
  public @NotNull List<? extends DocumentationTarget> documentationTargets(
      @NotNull PsiFile file, int offset) {
    var document = file.getViewProvider().getDocument();
    if (document == null || document.getUserData(CellView.KEY) == null) return List.of();
    var text = document.getImmutableCharSequence();
    if (offset >= text.length() || !Character.isJavaIdentifierPart(text.charAt(offset)))
      return List.of();
    var end = offset;
    while (end < text.length() && Character.isJavaIdentifierPart(text.charAt(end))) end++;
    var start = offset;
    while (start > 0 && Character.isJavaIdentifierPart(text.charAt(start - 1))) start--;
    return List.of(
        new Name(file.getProject(), document, text.subSequence(start, end).toString(), offset));
  }

  private record Name(Project project, Document document, String name, int offset)
      implements DocumentationTarget {
    @Override
    public @NotNull Pointer<? extends DocumentationTarget> createPointer() {
      return Pointer.hardPointer(this);
    }

    @Override
    public @NotNull TargetPresentation computePresentation() {
      return TargetPresentation.builder(name).presentation();
    }

    @Override
    public DocumentationResult computeDocumentation() {
      return DocumentationResult.asyncDocumentation(
          () -> {
            var text = document.getImmutableCharSequence().toString();
            if (offset > text.length()) return null;
            var answer = Typing.ask("textDocument/hover", document, text, offset);
            if (answer == null) return null;
            var said = answer.getAsJsonObject().getAsJsonObject("contents").get("value");
            return DocumentationResult.documentation(
                DocMarkdownToHtmlConverter.convert(project, said.getAsString()));
          });
    }
  }
}
