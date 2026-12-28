package net.clovernotebook.ide;

import com.intellij.icons.AllIcons;
import com.intellij.markdown.utils.doc.DocMarkdownToHtmlConverter;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.actionSystem.ActionGroup;
import com.intellij.openapi.actionSystem.ActionManager;
import com.intellij.openapi.actionSystem.ActionToolbar;
import com.intellij.openapi.actionSystem.DataKey;
import com.intellij.openapi.actionSystem.DataSink;
import com.intellij.openapi.actionSystem.UiDataProvider;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.editor.EditorFactory;
import com.intellij.openapi.editor.EditorKind;
import com.intellij.openapi.editor.colors.CodeInsightColors;
import com.intellij.openapi.editor.ex.EditorEx;
import com.intellij.openapi.editor.markup.HighlighterLayer;
import com.intellij.openapi.editor.markup.HighlighterTargetArea;
import com.intellij.openapi.editor.markup.RangeHighlighter;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.fileTypes.FileTypeManager;
import com.intellij.openapi.util.Key;
import com.intellij.testFramework.LightVirtualFile;
import com.intellij.ui.InplaceButton;
import com.intellij.ui.JBColor;
import com.intellij.ui.components.JBHtmlPane;
import com.intellij.ui.components.JBHtmlPaneConfiguration;
import com.intellij.ui.components.JBHtmlPaneStyleConfiguration;
import com.intellij.ui.components.JBLabel;
import com.intellij.util.ui.JBUI;
import com.intellij.util.ui.UIUtil;
import com.intellij.util.ui.components.BorderLayoutPanel;
import java.awt.BorderLayout;
import java.awt.Dimension;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.event.MouseWheelEvent;
import java.awt.geom.RoundRectangle2D;
import java.util.ArrayList;
import java.util.List;
import javax.swing.BoxLayout;
import javax.swing.JComponent;
import javax.swing.JPanel;
import javax.swing.SwingConstants;
import javax.swing.SwingUtilities;
import net.clovernotebook.ide.Notebook.Cell;
import net.clovernotebook.ide.Notebook.Kind;
import org.jetbrains.annotations.NotNull;

/** One cell: an editor of the IDE, a strip with the button that runs it, and its output. */
final class CellView extends JPanel implements Disposable, UiDataProvider {
  static final DataKey<CellView> CELL = DataKey.create("clover.notebook.cell");

  /** From the document of a cell to the cell, for what helps while typing. */
  static final Key<CellView> KEY = Key.create("clover.notebook.cell");

  final String id;
  final NotebookEditor notebook;
  final Document document;
  final EditorEx editor;
  final OutputView output = new OutputView();

  private final Card card;
  private final InplaceButton run;
  private final JBLabel order = new JBLabel("", SwingConstants.CENTER);
  private final JBLabel kindName = new JBLabel();
  private final JPanel below = new JPanel();
  private final JBHtmlPane text;
  private final List<RangeHighlighter> marks = new ArrayList<>();
  private volatile Kind kind;
  // The code that made the output. After a change, the output is an old one.
  private String ran;

  CellView(NotebookEditor notebook, Cell cell) {
    super(new BorderLayout());
    this.notebook = notebook;
    id = cell.id();
    kind = cell.kind();
    var type =
        kind == Kind.MARKDOWN
            ? FileTypeManager.getInstance().getFileTypeByExtension("md")
            : CellLanguage.Type.INSTANCE;
    var file = new LightVirtualFile("cell", type, cell.source());
    document = FileDocumentManager.getInstance().getDocument(file);
    document.putUserData(KEY, this);
    editor =
        (EditorEx)
            EditorFactory.getInstance()
                .createEditor(document, notebook.project(), file, false, EditorKind.MAIN_EDITOR);
    var settings = editor.getSettings();
    settings.setLineNumbersShown(false);
    settings.setFoldingOutlineShown(false);
    settings.setLineMarkerAreaShown(false);
    settings.setGutterIconsShown(false);
    settings.setAdditionalLinesCount(0);
    settings.setAdditionalColumnsCount(1);
    settings.setAdditionalPageAtBottom(false);
    settings.setRightMarginShown(false);
    settings.setCaretRowShown(false);
    settings.setVirtualSpace(false);
    settings.setUseSoftWraps(kind == Kind.MARKDOWN);
    editor.setBorder(JBUI.Borders.empty(6, 4, 6, 4));
    editor.setVerticalScrollbarVisible(false);
    editor.getGutterComponentEx().setPaintBackground(false);
    editor.getGutterComponentEx().setVisible(false);
    editor.getScrollPane().setWheelScrollingEnabled(false);
    editor.getScrollPane().addMouseWheelListener(this::scrollNotebook);

    setOpaque(false);
    run = new InplaceButton("Run Cell", AllIcons.Actions.Execute, event -> notebook.run(this));
    var strip = new JPanel(new BorderLayout());
    strip.setOpaque(false);
    strip.setPreferredSize(new Dimension(JBUI.scale(44), 0));
    var top = new BorderLayoutPanel();
    top.setOpaque(false);
    top.setBorder(JBUI.Borders.emptyTop(6));
    run.setPreferredSize(JBUI.size(22, 20));
    top.addToTop(run);
    order.setFont(JBUI.Fonts.smallFont());
    order.setForeground(UIUtil.getContextHelpForeground());
    top.addToCenter(order);
    strip.add(top, BorderLayout.NORTH);
    add(strip, BorderLayout.WEST);

    card = new Card(toolbar());
    below.setLayout(new BoxLayout(below, BoxLayout.Y_AXIS));
    below.setOpaque(false);
    kindName.setFont(JBUI.Fonts.smallFont());
    kindName.setForeground(UIUtil.getContextHelpForeground());
    kindName.setBorder(JBUI.Borders.empty(2, 0, 0, 2));
    kindName.setText("Declarations");
    kindName.setToolTipText(
        "Functions, types and macros for all cells. Other cells run inside main.");
    var line = new BorderLayoutPanel().addToRight(kindName);
    line.setOpaque(false);
    below.add(line);
    below.add(output);
    text = kind == Kind.MARKDOWN ? new JBHtmlPane(
        JBHtmlPaneStyleConfiguration.builder().build(), JBHtmlPaneConfiguration.builder().build()) : null;
    if (text != null) {
      text.setOpaque(false);
      text.setEditable(false);
      text.setBorder(JBUI.Borders.empty(2, 6));
      text.addMouseListener(
          new MouseAdapter() {
            @Override
            public void mouseClicked(MouseEvent event) {
              if (event.getClickCount() == 2) edit();
              else notebook.select(CellView.this);
            }
          });
    }
    var middle = new JPanel(new BorderLayout());
    middle.setOpaque(false);
    middle.add(card, BorderLayout.CENTER);
    middle.add(below, BorderLayout.SOUTH);
    add(middle, BorderLayout.CENTER);

    editor
        .getContentComponent()
        .addFocusListener(
            new java.awt.event.FocusAdapter() {
              @Override
              public void focusGained(java.awt.event.FocusEvent event) {
                notebook.select(CellView.this);
              }
            });
    output.show(cell.output());
    ran = cell.output() != null && !cell.output().has("stale") ? cell.source() : null;
    showKind();
    if (text != null && !cell.source().isBlank()) render();
    else card.show(editor.getComponent());
  }

  private ActionToolbar toolbar() {
    var group = (ActionGroup) ActionManager.getInstance().getAction("CloverNotebook.Cell");
    var toolbar = ActionManager.getInstance().createActionToolbar("CloverNotebookCell", group, true);
    toolbar.setTargetComponent(this);
    toolbar.setMiniMode(true);
    toolbar.getComponent().setBorder(JBUI.Borders.empty());
    return toolbar;
  }

  private void scrollNotebook(MouseWheelEvent event) {
    var target = notebook.scrollPane();
    target.dispatchEvent(SwingUtilities.convertMouseEvent(event.getComponent(), event, target));
  }

  Kind kind() {
    return kind;
  }

  String source() {
    return document.getText();
  }

  Cell cell() {
    return new Cell(id, kind, source(), saved());
  }

  /** The same without the output, which can be large. */
  Cell code() {
    return new Cell(id, kind, document.getImmutableCharSequence().toString(), null);
  }

  private com.google.gson.JsonObject saved() {
    var saved = output.saved();
    if (saved == null) return null;
    // The mark for an old output comes after what the program showed.
    var written = saved.deepCopy();
    var error = written.remove("error");
    if (source().equals(ran)) written.remove("stale");
    else written.addProperty("stale", true);
    if (error != null) written.add("error", error);
    return written;
  }

  void setKind(Kind next) {
    kind = next;
    showKind();
  }

  private void showKind() {
    run.setVisible(kind != Kind.MARKDOWN);
    order.setVisible(kind != Kind.MARKDOWN);
    kindName.getParent().setVisible(kind == Kind.DECLARATIONS);
  }

  /** Shows the text of a Markdown cell as people read it. */
  void render() {
    if (text == null || source().isBlank()) return;
    text.setText(DocMarkdownToHtmlConverter.convert(notebook.project(), source()));
    card.show(text);
  }

  void edit() {
    card.show(editor.getComponent());
    editor.getContentComponent().requestFocusInWindow();
  }

  void select(boolean selected) {
    card.selected = selected;
    card.repaint();
  }

  void hover(boolean hovered) {
    card.toolbar.getComponent().setVisible(hovered || card.selected);
  }

  void starts(int number) {
    ran = source();
    output.clear();
    order.setText("[" + number + "]");
  }

  void waits() {
    output.clear();
    ran = source();
    order.setText("[*]");
  }

  void setOrder(String text) {
    order.setText(text);
  }

  void busy(boolean busy) {
    run.setIcon(busy ? AllIcons.Actions.Suspend : AllIcons.Actions.Execute);
    run.setToolTipText(busy ? "Stop" : "Run Cell");
  }

  /** Underlines the places of these messages. */
  void show(List<Problem> problems) {
    marks.forEach(RangeHighlighter::dispose);
    marks.clear();
    for (var problem : problems) {
      if (problem.severity() == Problem.Severity.NOTE || problem.line() > document.getLineCount())
        continue;
      var start = document.getLineStartOffset(problem.line() - 1);
      var end = document.getLineEndOffset(problem.line() - 1);
      var from = Math.min(end, start + problem.column() - 1);
      var to = from;
      while (to < end && Character.isJavaIdentifierPart(document.getCharsSequence().charAt(to))) to++;
      // The mark needs something to stand below.
      if (to == from) to = Math.min(end, from + 1);
      if (to == from) from = Math.max(start, from - 1);
      var error = problem.severity() == Problem.Severity.ERROR;
      var mark =
          editor
              .getMarkupModel()
              .addRangeHighlighter(
                  error ? CodeInsightColors.ERRORS_ATTRIBUTES : CodeInsightColors.WARNINGS_ATTRIBUTES,
                  from,
                  to,
                  error ? HighlighterLayer.ERROR : HighlighterLayer.WARNING,
                  HighlighterTargetArea.EXACT_RANGE);
      var hint = problem.hint();
      mark.setErrorStripeTooltip(problem.message() + (hint == null ? "" : "\n" + hint));
      marks.add(mark);
    }
  }

  /** The room below the last cell stays empty. */
  @Override
  public Dimension getMaximumSize() {
    return new Dimension(Integer.MAX_VALUE, getPreferredSize().height);
  }

  void didNotRun() {
    if (order.getText().equals("[*]")) order.setText("");
  }

  @Override
  public void uiDataSnapshot(@NotNull DataSink sink) {
    sink.set(CELL, this);
  }

  @Override
  public void dispose() {
    output.clear();
    EditorFactory.getInstance().releaseEditor(editor);
  }

  /** The frame around the code, with the buttons of the cell at its top right. */
  private static final class Card extends JPanel {
    final ActionToolbar toolbar;
    boolean selected;
    private JComponent content;

    Card(ActionToolbar toolbar) {
      super(null);
      this.toolbar = toolbar;
      setOpaque(false);
      toolbar.getComponent().setVisible(false);
      add(toolbar.getComponent());
    }

    void show(JComponent next) {
      if (content != null) remove(content);
      content = next;
      add(next);
      revalidate();
      repaint();
    }

    private boolean isCode() {
      return !(content instanceof JBHtmlPane);
    }

    @Override
    public boolean isOptimizedDrawingEnabled() {
      return false;
    }

    @Override
    public Dimension getPreferredSize() {
      var gap = JBUI.scale(1);
      if (content instanceof JBHtmlPane && getWidth() > 0) content.setSize(getWidth() - 2 * gap, 1);
      return new Dimension(JBUI.scale(200), content.getPreferredSize().height + 2 * gap);
    }

    @Override
    public void doLayout() {
      var gap = JBUI.scale(1);
      content.setBounds(gap, gap, getWidth() - 2 * gap, getHeight() - 2 * gap);
      var size = toolbar.getComponent().getPreferredSize();
      toolbar.getComponent().setBounds(getWidth() - size.width - JBUI.scale(6), JBUI.scale(2), size.width, size.height);
    }

    @Override
    protected void paintChildren(Graphics graphics) {
      super.paintChildren(graphics);
      if (!isCode() && !selected) return;
      var g = (Graphics2D) graphics.create();
      g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
      g.setColor(selected ? JBUI.CurrentTheme.Focus.focusColor() : JBColor.border());
      var round = JBUI.scale(8);
      g.draw(
          new RoundRectangle2D.Double(0.5, 0.5, getWidth() - 1.0, getHeight() - 1.0, round, round));
      g.dispose();
    }
  }
}
