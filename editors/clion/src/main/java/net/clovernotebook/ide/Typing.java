package net.clovernotebook.ide;

import com.google.gson.JsonElement;
import com.intellij.ide.trustedProjects.TrustedProjects;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.ReadAction;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.progress.ProgressManager;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.jetbrains.annotations.Nullable;

/** What clangd says about a place in a cell. */
final class Typing {
  private static final int PATIENCE = 10_000;

  private Typing() {}

  /** Has clangd read the headers, so that the first suggestions come at once. */
  static void prepare(CellView view) {
    var text = view.source();
    ApplicationManager.getApplication()
        .executeOnPooledThread(() -> ask("textDocument/hover", view.document, text, 0));
  }

  /** Null if there is nothing to say, or if the user went on typing. Not on the UI thread. */
  static @Nullable JsonElement ask(String method, Document document, String text, int offset) {
    var view = document.getUserData(CellView.KEY);
    if (view == null || view.kind() == Notebook.Kind.MARKDOWN) return null;
    var notebook = view.notebook;
    // The options of a project can have the compiler do things.
    if (!TrustedProjects.isProjectTrusted(notebook.project())) return null;
    try {
      var cells =
          ReadAction.computeBlocking(
              () -> new ArrayList<>(notebook.cells().stream().map(CellView::code).toList()));
      var index = ReadAction.computeBlocking(() -> notebook.cells().indexOf(view));
      if (index < 0) return null;
      // Completion works on a copy, which has more in it.
      cells.set(index, new Notebook.Cell(view.id, view.kind(), text, null));
      var draft =
          Draft.of(cells, notebook.session().steps(), notebook.isTopToBottom(), notebook.cpp());
      var builder = new Builder(notebook.project(), notebook.folder(), notebook.cpp());
      var command = new ArrayList<String>();
      command.add(builder.compiler().path());
      command.addAll(builder.compilerArguments());
      // Such as stddef.h, which each compiler has for itself. The clangd of CLion has none.
      command.addAll(List.of("-idirafter", builder.compiler().headers()));
      var answer =
          Clangd.of(notebook.project())
              .ask(
                  method,
                  notebook.getFile().getUrl(),
                  draft.source,
                  notebook.cpp(),
                  command,
                  draft.place(index, offset));
      for (var waited = 0; waited < PATIENCE; waited += 20) {
        ProgressManager.checkCanceled();
        try {
          return answer.get(20, TimeUnit.MILLISECONDS);
        } catch (TimeoutException notYet) {
          // Looks whether the user went on.
        }
      }
      return null;
    } catch (Plan.Refused | ExecutionException | InterruptedException nothing) {
      return null;
    }
  }
}
