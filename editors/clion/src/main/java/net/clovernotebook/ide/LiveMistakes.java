package net.clovernotebook.ide;

import com.intellij.execution.ExecutionException;
import com.intellij.ide.trustedProjects.TrustedProjects;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.ModalityState;
import com.intellij.openapi.progress.EmptyProgressIndicator;
import com.intellij.openapi.progress.ProcessCanceledException;
import com.intellij.util.Alarm;
import java.io.IOException;
import java.util.List;

/** Has the compiler look at the notebook while the user types, with the same warnings as a run. */
final class LiveMistakes implements Disposable {
  private static final int PAUSE = 600;

  private final NotebookEditor notebook;
  private final Alarm later = new Alarm(Alarm.ThreadToUse.SWING_THREAD, this);
  private EmptyProgressIndicator checking;

  LiveMistakes(NotebookEditor notebook) {
    this.notebook = notebook;
  }

  void changed() {
    stop();
    later.addRequest(this::check, PAUSE);
  }

  private void stop() {
    later.cancelAllRequests();
    if (checking != null) checking.cancel();
    checking = null;
  }

  private void check() {
    var project = notebook.project();
    if (!NotebookSettings.of(project).checkWhileTyping
        || !TrustedProjects.isProjectTrusted(project)
        || notebook.session().isRunning()) return;
    var cells = notebook.cells().stream().map(CellView::code).toList();
    var steps = notebook.session().steps();
    var indicator = new EmptyProgressIndicator(ModalityState.nonModal());
    checking = indicator;
    ApplicationManager.getApplication()
        .executeOnPooledThread(
            () -> {
              List<Problem> problems;
              try {
                var draft = Draft.of(cells, steps, notebook.isTopToBottom(), notebook.cpp());
                var builder = new Builder(project, notebook.folder(), notebook.cpp());
                problems = draft.inCells(Problem.read(builder.check(draft.source, indicator)));
              } catch (Plan.Refused empty) {
                problems = List.of();
              } catch (ExecutionException | IOException | ProcessCanceledException error) {
                // A run says what is wrong.
                return;
              }
              var found = problems;
              ApplicationManager.getApplication()
                  .invokeLater(
                      () -> {
                        if (!indicator.isCanceled() && !notebook.session().isRunning())
                          notebook.showProblems(found);
                      },
                      ModalityState.any(),
                      ignored -> project.isDisposed());
            });
  }

  @Override
  public void dispose() {
    stop();
  }
}
