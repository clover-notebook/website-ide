package net.clovernotebook.ide;

import com.intellij.openapi.actionSystem.ActionUpdateThread;
import com.intellij.openapi.actionSystem.AnActionEvent;
import com.intellij.openapi.actionSystem.DefaultActionGroup;
import com.intellij.openapi.actionSystem.ToggleAction;
import com.intellij.openapi.actionSystem.ex.ComboBoxAction;
import com.intellij.openapi.options.ShowSettingsUtil;
import com.intellij.openapi.project.DumbAwareAction;
import com.intellij.openapi.actionSystem.DataContext;
import com.intellij.openapi.actionSystem.Presentation;
import javax.swing.JComponent;
import net.clovernotebook.ide.Notebook.Kind;
import org.jetbrains.annotations.NotNull;

/** The buttons and shortcuts of a notebook. plugin.xml has their names, icons and keys. */
public final class NotebookActions {
  private NotebookActions() {}

  /** Something to do with a notebook. It is off outside of one. */
  abstract static class InNotebook extends DumbAwareAction {
    abstract void run(NotebookEditor notebook);

    boolean isOn(NotebookEditor notebook) {
      return true;
    }

    @Override
    public void actionPerformed(@NotNull AnActionEvent event) {
      var notebook = event.getData(NotebookEditor.KEY);
      if (notebook != null) run(notebook);
    }

    @Override
    public void update(@NotNull AnActionEvent event) {
      var notebook = event.getData(NotebookEditor.KEY);
      event.getPresentation().setEnabled(notebook != null && isOn(notebook));
    }

    @Override
    public @NotNull ActionUpdateThread getActionUpdateThread() {
      return ActionUpdateThread.EDT;
    }
  }

  /** Something to do with one cell: the one whose button it is, or the selected one. */
  abstract static class InCell extends InNotebook {
    abstract void run(NotebookEditor notebook, CellView cell);

    boolean isOn(CellView cell) {
      return true;
    }

    static CellView cell(AnActionEvent event) {
      var cell = event.getData(CellView.CELL);
      if (cell != null) return cell;
      var notebook = event.getData(NotebookEditor.KEY);
      return notebook == null ? null : notebook.selected();
    }

    @Override
    final void run(NotebookEditor notebook) {}

    @Override
    public void actionPerformed(@NotNull AnActionEvent event) {
      var cell = cell(event);
      if (cell != null) run(cell.notebook, cell);
    }

    @Override
    public void update(@NotNull AnActionEvent event) {
      var cell = cell(event);
      event.getPresentation().setEnabled(cell != null && isOn(cell));
    }
  }

  public static final class RunCell extends InCell {
    @Override
    void run(NotebookEditor notebook, CellView cell) {
      if (cell.kind() == Kind.MARKDOWN) cell.render();
      else notebook.session().run(cell, notebook.isTopToBottom());
    }
  }

  public static final class RunAndGoOn extends InCell {
    @Override
    void run(NotebookEditor notebook, CellView cell) {
      if (cell.kind() == Kind.MARKDOWN) cell.render();
      else notebook.session().run(cell, notebook.isTopToBottom());
      var next = notebook.cells().indexOf(cell) + 1;
      if (next == notebook.cells().size()) notebook.add(next, Kind.CODE);
      else notebook.go(notebook.cells().get(next));
    }
  }

  public static final class RunToHere extends InCell {
    @Override
    boolean isOn(CellView cell) {
      return cell.kind() != Kind.MARKDOWN && !cell.notebook.session().isRunning();
    }

    @Override
    void run(NotebookEditor notebook, CellView cell) {
      notebook.session().run(cell, true);
    }
  }

  public static final class RunAll extends InNotebook {
    @Override
    boolean isOn(NotebookEditor notebook) {
      return !notebook.session().isRunning();
    }

    @Override
    void run(NotebookEditor notebook) {
      notebook.session().runAll();
    }
  }

  public static final class Stop extends InNotebook {
    @Override
    boolean isOn(NotebookEditor notebook) {
      return notebook.session().isRunning();
    }

    @Override
    void run(NotebookEditor notebook) {
      notebook.session().stop();
    }
  }

  public static final class Restart extends InNotebook {
    @Override
    void run(NotebookEditor notebook) {
      notebook.session().restart();
    }
  }

  public static final class ClearOutputs extends InNotebook {
    @Override
    void run(NotebookEditor notebook) {
      notebook.clearOutputs();
    }
  }

  public static final class AddCode extends InNotebook {
    @Override
    void run(NotebookEditor notebook) {
      notebook.add(notebook.cells().indexOf(notebook.selected()) + 1, Kind.CODE);
    }
  }

  public static final class AddMarkdown extends InNotebook {
    @Override
    void run(NotebookEditor notebook) {
      notebook.add(notebook.cells().indexOf(notebook.selected()) + 1, Kind.MARKDOWN);
    }
  }

  public static final class Delete extends InCell {
    @Override
    void run(NotebookEditor notebook, CellView cell) {
      notebook.remove(cell);
    }
  }

  public static final class MoveUp extends InCell {
    @Override
    boolean isOn(CellView cell) {
      return cell.notebook.cells().indexOf(cell) > 0;
    }

    @Override
    void run(NotebookEditor notebook, CellView cell) {
      notebook.move(cell, -1);
    }
  }

  public static final class MoveDown extends InCell {
    @Override
    boolean isOn(CellView cell) {
      return cell.notebook.cells().indexOf(cell) < cell.notebook.cells().size() - 1;
    }

    @Override
    void run(NotebookEditor notebook, CellView cell) {
      notebook.move(cell, 1);
    }
  }

  abstract static class Type extends ToggleAction implements com.intellij.openapi.project.DumbAware {
    private final Kind kind;

    Type(Kind kind) {
      this.kind = kind;
    }

    @Override
    public boolean isSelected(@NotNull AnActionEvent event) {
      var cell = InCell.cell(event);
      return cell != null && cell.kind() == kind;
    }

    @Override
    public void setSelected(@NotNull AnActionEvent event, boolean on) {
      var cell = InCell.cell(event);
      if (cell != null && on) cell.notebook.change(cell, kind);
    }

    @Override
    public @NotNull ActionUpdateThread getActionUpdateThread() {
      return ActionUpdateThread.EDT;
    }
  }

  public static final class ToCode extends Type {
    public ToCode() {
      super(Kind.CODE);
    }
  }

  public static final class ToDeclarations extends Type {
    public ToDeclarations() {
      super(Kind.DECLARATIONS);
    }
  }

  public static final class ToMarkdown extends Type {
    public ToMarkdown() {
      super(Kind.MARKDOWN);
    }
  }

  /** Whether a cell goes on from the last one that ran, or runs all cells above it first. */
  public static final class TopToBottom extends ToggleAction
      implements com.intellij.openapi.project.DumbAware {
    @Override
    public boolean isSelected(@NotNull AnActionEvent event) {
      var notebook = event.getData(NotebookEditor.KEY);
      return notebook != null && notebook.isTopToBottom();
    }

    @Override
    public void setSelected(@NotNull AnActionEvent event, boolean on) {
      var notebook = event.getData(NotebookEditor.KEY);
      if (notebook != null) notebook.setTopToBottom(on);
    }

    @Override
    public @NotNull ActionUpdateThread getActionUpdateThread() {
      return ActionUpdateThread.EDT;
    }
  }

  public static final class Settings extends InNotebook {
    @Override
    void run(NotebookEditor notebook) {
      ShowSettingsUtil.getInstance()
          .showSettingsDialog(notebook.project(), NotebookSettingsPage.class);
    }
  }

  /** Chooses the toolchain, as the profiles of CMake do. */
  public static final class Toolchain extends ComboBoxAction
      implements com.intellij.openapi.project.DumbAware {
    @Override
    public void update(@NotNull AnActionEvent event) {
      var project = event.getProject();
      var name = project == null ? null : Compiler.nameOf(NotebookSettings.of(project).toolchain);
      event.getPresentation().setText(name == null ? "No Toolchain" : name, false);
      event.getPresentation().setDescription("The toolchain that builds the notebooks");
    }

    @Override
    public @NotNull ActionUpdateThread getActionUpdateThread() {
      return ActionUpdateThread.BGT;
    }

    @Override
    protected @NotNull DefaultActionGroup createPopupActionGroup(
        @NotNull JComponent button, @NotNull DataContext context) {
      var group = new DefaultActionGroup();
      for (var name : Compiler.toolchains())
        group.add(
            new DumbAwareAction(name) {
              @Override
              public void actionPerformed(@NotNull AnActionEvent event) {
                if (event.getProject() != null)
                  NotebookSettings.of(event.getProject()).toolchain = name;
              }
            });
      group.addSeparator();
      group.add(
          new DumbAwareAction("Manage Toolchains…") {
            @Override
            public void actionPerformed(@NotNull AnActionEvent event) {
              ShowSettingsUtil.getInstance().showSettingsDialog(event.getProject(), "Toolchains");
            }
          });
      return group;
    }

    @Override
    public @NotNull JComponent createCustomComponent(
        @NotNull Presentation presentation, @NotNull String place) {
      var button = super.createCustomComponent(presentation, place);
      button.setOpaque(false);
      return button;
    }
  }
}
