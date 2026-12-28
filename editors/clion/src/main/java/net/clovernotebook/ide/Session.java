package net.clovernotebook.ide;

import com.google.gson.JsonObject;
import com.intellij.execution.ExecutionException;
import com.intellij.ide.ActivityTracker;
import com.intellij.ide.trustedProjects.TrustedProjects;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.ModalityState;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.progress.EmptyProgressIndicator;
import com.intellij.openapi.progress.ProcessCanceledException;
import com.intellij.openapi.util.io.FileUtil;
import java.io.IOException;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

/** Runs cells one after the other. What ran well stays for the next cell. */
final class Session implements Disposable {
  private final NotebookEditor notebook;
  private List<Plan.Step> steps = List.of();
  private Told told = Told.NOTHING;
  private String toolchain;
  private int order;

  // Of the run that is going on. Only used on the UI thread, except for stopping.
  private volatile EmptyProgressIndicator building;
  private volatile ProgramRun running;
  private Map<Integer, CellView> shown = Map.of();
  private CellView current;

  Session(NotebookEditor notebook) {
    this.notebook = notebook;
  }

  boolean isRunning() {
    return building != null;
  }

  List<Plan.Step> steps() {
    return steps;
  }

  void restart() {
    stop();
    forget();
    for (var cell : notebook.cells()) cell.setOrder("");
  }

  private void forget() {
    steps = List.of();
    told = Told.NOTHING;
    order = 0;
  }

  void stop() {
    var indicator = building;
    if (indicator != null) indicator.cancel();
    var program = running;
    if (program != null) program.stop();
  }

  void runAll() {
    run(null, notebook.isTopToBottom());
  }

  /** `cell` is null for all of them. `through` runs all cells up to this one from the start. */
  void run(CellView cell, boolean through) {
    if (isRunning()) return;
    var project = notebook.project();
    if (!TrustedProjects.isProjectTrusted(project)) {
      if (cell == null) cell = notebook.cells().getFirst();
      cell.output.clear();
      cell.output.note("Trust this project to run its notebooks.");
      return;
    }
    // Headers are read from the disk.
    FileDocumentManager.getInstance().saveAllDocuments();
    var views = List.copyOf(notebook.cells());
    var cpp = notebook.cpp();
    // "Run to here" is a fresh program too, but Free mode goes on from there.
    var livesOn = !notebook.isTopToBottom();
    var chosen = Compiler.nameOf(NotebookSettings.of(project).toolchain);
    if (chosen == null || !chosen.equals(toolchain)) forget();
    toolchain = chosen;
    if (cell == null || through) forget();
    Plan plan;
    try {
      plan =
          Plan.of(
              views.stream().map(CellView::cell).toList(),
              cell == null ? -1 : views.indexOf(cell),
              steps,
              through,
              cpp,
              livesOn);
    } catch (Plan.Refused refused) {
      if (cell == null) cell = views.getFirst();
      cell.output.clear();
      cell.output.note(refused.getMessage());
      return;
    }
    shown = new HashMap<>();
    for (var i = plan.replay(); i < plan.steps().size(); i++) {
      var view = views.get(plan.indices().get(i));
      shown.put(i, view);
      view.waits();
      view.busy(true);
    }
    current = shown.get(plan.replay());
    var indicator = new EmptyProgressIndicator(ModalityState.any());
    building = indicator;
    var before = told;
    var folder = notebook.getFile().getParent();
    var beside = Path.of(folder == null ? project.getBasePath() : folder.getPath());
    ApplicationManager.getApplication()
        .executeOnPooledThread(() -> work(plan, before, beside, cpp, livesOn, indicator));
    ActivityTracker.getInstance().inc();
  }

  private void work(
      Plan plan,
      Told before,
      Path beside,
      boolean cpp,
      boolean livesOn,
      EmptyProgressIndicator indicator) {
    Path folder = null;
    try {
      var builder = new Builder(notebook.project(), beside, cpp);
      var built = builder.build(plan.source(), indicator);
      folder = built.folder();
      if (indicator.isCanceled()) {
        finish(() -> current.output.note("Stopped."));
        return;
      }
      var problems = Problem.read(built.output());
      if (built.program() == null) {
        finish(() -> showMistake(plan, problems, built.output()));
        return;
      }
      onScreen(() -> notebook.showProblems(problems));
      var program =
          new ProgramRun(new Screen(), plan.steps().size(), plan.replay(), livesOn && cpp);
      running = program;
      if (indicator.isCanceled()) program.stop();
      var ended = program.run(builder, built, plan.source(), before);
      finish(() -> ended(plan, before, ended, livesOn));
    } catch (Plan.Refused | ExecutionException | IOException error) {
      finish(() -> current.output.note(error.getMessage()));
    } catch (ProcessCanceledException | InterruptedException stopped) {
      finish(() -> current.output.note("Stopped."));
    } catch (RuntimeException | Error error) {
      finish(() -> current.output.note("Something in the plugin failed: " + error));
      throw error;
    } finally {
      if (folder != null) FileUtil.delete(folder.toFile());
    }
  }

  private void onScreen(Runnable work) {
    ApplicationManager.getApplication()
        .invokeLater(work, ModalityState.any(), ignored -> notebook.project().isDisposed());
  }

  private void finish(Runnable last) {
    running = null;
    onScreen(
        () -> {
          last.run();
          for (var view : shown.values()) {
            view.busy(false);
            view.output.stopAsking();
          }
          // Those that never started.
          for (var view : notebook.cells()) view.didNotRun();
          building = null;
          notebook.storeLater();
          ActivityTracker.getInstance().inc();
        });
  }

  private void showMistake(Plan plan, List<Problem> problems, String text) {
    notebook.showProblems(problems);
    var wrong =
        problems.stream()
            .filter(problem -> problem.severity() == Problem.Severity.ERROR)
            .findFirst()
            .orElse(null);
    if (wrong != null)
      IntStream.range(plan.replay(), plan.steps().size())
          .filter(step -> plan.indices().get(step) == wrong.cell())
          .findFirst()
          .ifPresent(step -> current = shown.get(step));
    current.output.text(text.isEmpty() ? "The build failed." : text, true);
    if (wrong != null && wrong.hint() != null) current.output.note(wrong.hint());
  }

  private void ended(Plan plan, Told before, ProgramRun.Ended ended, boolean livesOn) {
    if (ended.problem() != null) current.output.note(ended.problem());
    else if (ended.code() != 0)
      current.output.note("The program ended with exit code " + ended.code() + ".");
    else if (!livesOn) return;
    else if (ended.complete()) {
      steps = plan.steps();
      told = before.and(ended.told());
    } else
      current.output.note(
          "The program ended early, so the session is as it was before this cell.");
  }

  /** Shows what the program does, on the UI thread and in the right order. */
  private final class Screen implements ProgramRun.Listener {
    @Override
    public void cell(int step) {
      onScreen(
          () -> {
            current = shown.get(step);
            current.starts(++order);
          });
    }

    @Override
    public void text(String text, boolean error) {
      onScreen(() -> current.output.text(text, error));
    }

    @Override
    public void charts(JsonObject charts) {
      onScreen(() -> current.output.charts(charts));
    }

    @Override
    public void picture(Media.Picture picture) {
      onScreen(() -> current.output.picture(picture));
    }

    @Override
    public void sound(Media.Sound sound) {
      onScreen(() -> current.output.sound(sound));
    }

    @Override
    public void asks() {
      onScreen(
          () -> {
            var program = running;
            if (program != null) current.output.ask(program::answer);
          });
    }
  }

  @Override
  public void dispose() {
    stop();
  }
}
