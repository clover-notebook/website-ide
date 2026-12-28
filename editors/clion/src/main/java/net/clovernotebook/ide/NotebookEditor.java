package net.clovernotebook.ide;

import com.intellij.openapi.actionSystem.ActionGroup;
import com.intellij.openapi.actionSystem.ActionManager;
import com.intellij.openapi.actionSystem.DataKey;
import com.intellij.openapi.actionSystem.DataSink;
import com.intellij.openapi.actionSystem.UiDataProvider;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.command.CommandProcessor;
import com.intellij.openapi.command.WriteCommandAction;
import com.intellij.openapi.command.undo.DocumentReference;
import com.intellij.openapi.command.undo.DocumentReferenceManager;
import com.intellij.openapi.command.undo.DocumentReferenceProvider;
import com.intellij.openapi.command.undo.UndoUtil;
import com.intellij.openapi.command.undo.UndoManager;
import com.intellij.openapi.command.undo.UndoableAction;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.editor.EditorFactory;
import com.intellij.openapi.editor.event.DocumentEvent;
import com.intellij.openapi.editor.event.DocumentListener;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.fileEditor.FileDocumentManagerListener;
import com.intellij.openapi.fileEditor.FileEditor;
import com.intellij.openapi.fileEditor.FileEditorState;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Disposer;
import com.intellij.openapi.util.UserDataHolderBase;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.ui.EditorNotificationPanel;
import com.intellij.ui.components.ActionLink;
import com.intellij.ui.components.JBScrollPane;
import com.intellij.util.Alarm;
import com.intellij.util.ui.JBUI;
import com.intellij.util.ui.UIUtil;
import java.awt.BorderLayout;
import java.awt.Component;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Rectangle;
import java.awt.event.MouseEvent;
import java.beans.PropertyChangeListener;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.swing.BoxLayout;
import javax.swing.JComponent;
import javax.swing.JPanel;
import javax.swing.Scrollable;
import javax.swing.SwingUtilities;
import net.clovernotebook.ide.Notebook.Cell;
import net.clovernotebook.ide.Notebook.Kind;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * Shows a notebook as cells. The cells own what is on the screen, and `store` writes it into the
 * document of the file, which the IDE saves like any other.
 */
final class NotebookEditor extends UserDataHolderBase
    implements FileEditor, DocumentReferenceProvider {
  static final DataKey<NotebookEditor> KEY = DataKey.create("clover.notebook.editor");

  private final Project project;
  private final VirtualFile file;
  private final Document document;
  private final boolean cpp;
  private final List<CellView> cells = new ArrayList<>();
  private final Column column = new Column();
  private final JBScrollPane scroll = new JBScrollPane(column);
  private final JPanel panel = new Root();
  private final Alarm later;
  private final Session session;
  private final LiveMistakes mistakes;
  // Undo of a new, removed or moved cell needs a document that it belongs to.
  private final Document structure = EditorFactory.getInstance().createDocument("");
  private CellView selected;
  private volatile boolean topToBottom;
  private final boolean namesCpp;
  // Whether what is on the screen is on its way into the file, or the other way around.
  private boolean storing, reading;
  private EditorNotificationPanel problem;

  NotebookEditor(Project project, VirtualFile file, Document document) {
    this.project = project;
    this.file = file;
    this.document = document;
    later = new Alarm(Alarm.ThreadToUse.SWING_THREAD, this);
    Notebook notebook = null;
    String wrong = null;
    try {
      notebook = Notebook.read(document.getText());
    } catch (Notebook.Invalid error) {
      wrong = error.getMessage();
    }
    namesCpp = notebook != null && notebook.namesCpp();
    cpp = namesCpp || "cppcnb".equals(file.getExtension());
    session = new Session(this);
    Disposer.register(this, session);
    mistakes = new LiveMistakes(this);
    Disposer.register(this, mistakes);

    var actions = ActionManager.getInstance();
    var toolbar =
        actions.createActionToolbar(
            "CloverNotebook", (ActionGroup) actions.getAction("CloverNotebook.Toolbar"), true);
    var right =
        actions.createActionToolbar(
            "CloverNotebookRight",
            (ActionGroup) actions.getAction("CloverNotebook.ToolbarRight"),
            true);
    toolbar.setTargetComponent(panel);
    right.setTargetComponent(panel);
    right.setReservePlaceAutoPopupIcon(false);
    var top = new JPanel(new BorderLayout());
    top.add(toolbar.getComponent(), BorderLayout.CENTER);
    top.add(right.getComponent(), BorderLayout.EAST);
    top.setBorder(JBUI.Borders.customLineBottom(com.intellij.ui.JBColor.border()));
    panel.add(top, BorderLayout.NORTH);
    scroll.setBorder(JBUI.Borders.empty());
    scroll.setHorizontalScrollBarPolicy(JBScrollPane.HORIZONTAL_SCROLLBAR_NEVER);
    scroll.getVerticalScrollBar().setUnitIncrement(JBUI.scale(20));
    panel.add(scroll, BorderLayout.CENTER);
    if (notebook != null) load(notebook);
    else fail(wrong);
    follow();
    cells.stream()
        .filter(cell -> cell.kind() != Kind.MARKDOWN)
        .findFirst()
        .ifPresent(Typing::prepare);
  }

  /** Everything inside of the notebook can find it. */
  private final class Root extends JPanel implements UiDataProvider {
    Root() {
      super(new BorderLayout());
    }

    @Override
    public void uiDataSnapshot(@NotNull DataSink sink) {
      sink.set(KEY, NotebookEditor.this);
    }
  }

  Project project() {
    return project;
  }

  boolean cpp() {
    return cpp;
  }

  boolean isTopToBottom() {
    return topToBottom;
  }

  /** Where the notebook is, for the files that it includes and reads. */
  Path folder() {
    var parent = file.getParent();
    return Path.of(parent == null ? project.getBasePath() : parent.getPath());
  }

  Session session() {
    return session;
  }

  JBScrollPane scrollPane() {
    return scroll;
  }

  List<CellView> cells() {
    return cells;
  }

  @Nullable CellView selected() {
    return selected;
  }

  // --- Between the file and the screen ---

  private void load(Notebook notebook) {
    reading = true;
    try {
      topToBottom = notebook.topToBottom();
      if (problem != null) panel.remove(problem);
      problem = null;
      // Cells that did not change keep their place, their Undo and their part of the session.
      var kept = new ArrayList<>(cells);
      cells.clear();
      for (var cell : notebook.cells()) {
        var same =
            kept.stream()
                .filter(view -> view.kind() == cell.kind() && view.source().equals(cell.source()))
                .findFirst()
                .orElse(null);
        if (same != null) {
          kept.remove(same);
          same.output.show(cell.output());
        }
        cells.add(same != null ? same : new CellView(this, cell));
      }
      kept.forEach(Disposer::dispose);
      if (cells.isEmpty()) cells.add(new CellView(this, new Cell(Kind.CODE, "", null)));
      arrange();
      select(cells.contains(selected) ? selected : cells.getFirst());
    } finally {
      reading = false;
    }
  }

  private void fail(String message) {
    problem = new EditorNotificationPanel(EditorNotificationPanel.Status.Error);
    problem.text(message + " You can correct it in the Text tab below.");
    panel.add(problem, BorderLayout.SOUTH);
  }

  private Notebook notebook() {
    return new Notebook(
        cells.stream().map(CellView::cell).toList(), topToBottom, namesCpp);
  }

  /** Soon, because each key would write the whole file otherwise. */
  void storeLater() {
    if (reading || problem != null) return;
    later.cancelAllRequests();
    later.addRequest(this::store, 300);
  }

  void store() {
    later.cancelAllRequests();
    if (problem != null || project.isDisposed()) return;
    // A file that only opened stays as it is.
    var change = SmallestChange.between(document.getImmutableCharSequence(), notebook().write());
    if (change == null || !document.isWritable()) return;
    storing = true;
    // The cells have their own Undo.
    UndoUtil.disableUndoFor(document);
    try {
      ApplicationManager.getApplication()
          .runWriteAction(
              () ->
                  CommandProcessor.getInstance()
                      .runUndoTransparentAction(
                          () ->
                              document.replaceString(change.from(), change.to(), change.text())));
    } finally {
      UndoUtil.enableUndoFor(document);
      storing = false;
    }
  }

  private void follow() {
    document.addDocumentListener(
        new DocumentListener() {
          @Override
          public void documentChanged(@NotNull DocumentEvent event) {
            if (storing) return;
            // Such as another branch, or a change in the Text tab.
            later.cancelAllRequests();
            try {
              load(Notebook.read(document.getText()));
            } catch (Notebook.Invalid error) {
              if (problem == null) fail(error.getMessage());
            }
          }
        },
        this);
    EditorFactory.getInstance()
        .getEventMulticaster()
        .addDocumentListener(
            new DocumentListener() {
              @Override
              public void documentChanged(@NotNull DocumentEvent event) {
                var view = event.getDocument().getUserData(CellView.KEY);
                if (view == null || view.notebook != NotebookEditor.this) return;
                storeLater();
                mistakes.changed();
                column.revalidate();
              }
            },
            this);
    ApplicationManager.getApplication()
        .getMessageBus()
        .connect(this)
        .subscribe(
            FileDocumentManagerListener.TOPIC,
            new FileDocumentManagerListener() {
              @Override
              public void beforeAllDocumentsSaving() {
                if (!later.isEmpty()) store();
              }

              @Override
              public void beforeDocumentSaving(@NotNull Document saved) {
                if (saved == document && !later.isEmpty()) store();
              }
            });
  }

  // --- Cells ---

  private void arrange() {
    column.removeAll();
    for (var i = 0; i < cells.size(); i++) {
      column.add(new Between(i));
      column.add(cells.get(i));
    }
    column.add(new Between(cells.size()));
    column.revalidate();
    column.repaint();
  }

  void select(CellView view) {
    if (selected == view) return;
    if (selected != null) {
      var before = selected;
      before.select(false);
      before.hover(false);
    }
    selected = view;
    if (view == null) return;
    view.select(true);
    view.hover(true);
  }

  /** Puts the caret into a cell and shows it. */
  void go(CellView view) {
    select(view);
    if (view.kind() == Kind.MARKDOWN && !view.source().isBlank()) panel.requestFocusInWindow();
    else view.editor.getContentComponent().requestFocusInWindow();
    SwingUtilities.invokeLater(
        () -> view.scrollRectToVisible(new Rectangle(0, 0, view.getWidth(), view.getHeight())));
  }

  /** Changes which cells there are, with Undo. */
  private void rearrange(String name, List<Cell> after) {
    var before = cells.stream().map(CellView::cell).toList();
    var reference = DocumentReferenceManager.getInstance().create(structure);
    WriteCommandAction.writeCommandAction(project)
        .withName(name)
        .run(
            () -> {
              place(after);
              UndoManager.getInstance(project)
                  .undoableActionPerformed(
                      new UndoableAction() {
                        @Override
                        public void undo() {
                          place(before);
                        }

                        @Override
                        public void redo() {
                          place(after);
                        }

                        @Override
                        public DocumentReference @NotNull [] getAffectedDocuments() {
                          return new DocumentReference[] {reference};
                        }

                        @Override
                        public boolean isGlobal() {
                          return false;
                        }
                      });
            });
    storeLater();
  }

  // A cell that is still there keeps its text: Undo of its text is its own.
  private void place(List<Cell> wanted) {
    var known = new ArrayList<>(cells);
    cells.clear();
    for (var cell : wanted) {
      var view =
          known.stream().filter(one -> one.id.equals(cell.id())).findFirst().orElse(null);
      if (view != null) known.remove(view);
      if (view != null && (view.kind() == Kind.MARKDOWN) != (cell.kind() == Kind.MARKDOWN)) {
        Disposer.dispose(view);
        view = null;
      }
      if (view == null) view = new CellView(this, cell);
      else view.setKind(cell.kind());
      cells.add(view);
    }
    known.forEach(Disposer::dispose);
    arrange();
    mistakes.changed();
    if (!cells.contains(selected)) {
      selected = null;
      select(cells.getFirst());
    }
    storeLater();
  }

  private List<Cell> current() {
    return new ArrayList<>(cells.stream().map(CellView::cell).toList());
  }

  void add(int index, Kind kind) {
    if (cells.size() >= Notebook.MOST_CELLS) return;
    var after = current();
    after.add(index, new Cell(kind, "", null));
    rearrange("Add Cell", after);
    go(cells.get(index));
  }

  void remove(CellView view) {
    var index = cells.indexOf(view);
    var after = current();
    after.remove(index);
    if (after.isEmpty()) after.add(new Cell(Kind.CODE, "", null));
    rearrange("Delete Cell", after);
    go(cells.get(Math.min(index, cells.size() - 1)));
  }

  void move(CellView view, int by) {
    var index = cells.indexOf(view);
    if (index + by < 0 || index + by >= cells.size()) return;
    var after = current();
    after.add(index + by, after.remove(index));
    rearrange("Move Cell", after);
    go(view);
  }

  void change(CellView view, Kind kind) {
    if (view.kind() == kind) return;
    var index = cells.indexOf(view);
    var after = current();
    var cell = after.get(index);
    after.set(
        index,
        new Cell(cell.id(), kind, cell.source(), kind == Kind.MARKDOWN ? null : cell.output()));
    rearrange("Change Cell Type", after);
    go(cells.get(index));
  }

  void setTopToBottom(boolean value) {
    topToBottom = value;
    session.restart();
    storeLater();
  }

  void clearOutputs() {
    for (var cell : cells) cell.output.clear();
    storeLater();
  }

  void run(CellView view) {
    if (session.isRunning()) session.stop();
    else session.run(view, topToBottom);
  }

  /** Marks what the compiler says in the code of the cells. */
  void showProblems(List<Problem> problems) {
    for (var i = 0; i < cells.size(); i++) {
      var index = i;
      cells.get(i).show(problems.stream().filter(one -> one.cell() == index).toList());
    }
  }

  /** The place between two cells, which offers a new one when the pointer is there. */
  private final class Between extends JPanel {
    Between(int index) {
      super(new FlowLayout(FlowLayout.CENTER, JBUI.scale(12), 0));
      setOpaque(false);
      setBorder(JBUI.Borders.empty(1, 44, 1, 0));
      add(link("+ Code", index, Kind.CODE));
      add(link("+ Markdown", index, Kind.MARKDOWN));
      offer(false);
    }

    private ActionLink link(String text, int index, Kind kind) {
      var link = new ActionLink(text);
      link.addActionListener(event -> NotebookEditor.this.add(index, kind));
      link.setFont(JBUI.Fonts.smallFont());
      link.setFocusable(false);
      return link;
    }

    void offer(boolean visible) {
      for (var part : getComponents()) part.setVisible(visible);
    }

    @Override
    public Dimension getPreferredSize() {
      return new Dimension(0, JBUI.scale(20));
    }

    @Override
    public Dimension getMaximumSize() {
      return new Dimension(Integer.MAX_VALUE, JBUI.scale(20));
    }
  }

  /** All cells below each other, as wide as the window. */
  private final class Column extends JPanel implements Scrollable {
    private Component hovered;

    Column() {
      setLayout(new BoxLayout(this, BoxLayout.Y_AXIS));
      setBorder(JBUI.Borders.empty(4, 4, 60, 20));
      setBackground(
          com.intellij.openapi.editor.colors.EditorColorsManager.getInstance()
              .getGlobalScheme()
              .getDefaultBackground());
      UIUtil.addAwtListener(
          event -> {
            if (event instanceof MouseEvent mouse && isShowing()) follow(mouse);
          },
          java.awt.AWTEvent.MOUSE_MOTION_EVENT_MASK,
          NotebookEditor.this);
    }

    private void follow(MouseEvent event) {
      var inside = SwingUtilities.isDescendingFrom(event.getComponent(), scroll);
      var point = SwingUtilities.convertPoint(event.getComponent(), event.getPoint(), this);
      var now = inside ? getComponentAt(point) : null;
      if (now == hovered) return;
      hover(hovered, false);
      hovered = now;
      hover(now, true);
    }

    private void hover(Component part, boolean on) {
      if (part instanceof CellView cell) cell.hover(on);
      else if (part instanceof Between between) between.offer(on);
    }

    @Override
    public Dimension getPreferredScrollableViewportSize() {
      return getPreferredSize();
    }

    @Override
    public int getScrollableUnitIncrement(Rectangle visible, int orientation, int direction) {
      return JBUI.scale(20);
    }

    @Override
    public int getScrollableBlockIncrement(Rectangle visible, int orientation, int direction) {
      return visible.height;
    }

    @Override
    public boolean getScrollableTracksViewportWidth() {
      return true;
    }

    @Override
    public boolean getScrollableTracksViewportHeight() {
      return getPreferredSize().height < getParent().getHeight();
    }
  }

  // --- What the IDE asks ---

  @Override
  public @NotNull java.util.Collection<DocumentReference> getDocumentReferences() {
    var manager = DocumentReferenceManager.getInstance();
    var all = new ArrayList<DocumentReference>();
    all.add(manager.create(structure));
    for (var cell : cells) all.add(manager.create(cell.document));
    return all;
  }

  @Override
  public @NotNull JComponent getComponent() {
    return panel;
  }

  @Override
  public @Nullable JComponent getPreferredFocusedComponent() {
    return selected == null ? panel : selected.editor.getContentComponent();
  }

  @Override
  public @NotNull String getName() {
    return "Notebook";
  }

  @Override
  public @NotNull VirtualFile getFile() {
    return file;
  }

  @Override
  public void setState(@NotNull FileEditorState state) {}

  @Override
  public boolean isModified() {
    return FileDocumentManager.getInstance().isDocumentUnsaved(document);
  }

  @Override
  public boolean isValid() {
    return file.isValid();
  }

  @Override
  public void deselectNotify() {
    if (!later.isEmpty()) store();
  }

  @Override
  public void addPropertyChangeListener(@NotNull PropertyChangeListener listener) {}

  @Override
  public void removePropertyChangeListener(@NotNull PropertyChangeListener listener) {}

  @Override
  public void dispose() {
    if (!later.isEmpty()) store();
    if (!project.isDisposed()) Clangd.of(project).close(file.getUrl());
    cells.forEach(Disposer::dispose);
    cells.clear();
  }
}
