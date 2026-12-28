package net.clovernotebook.ide;

import com.intellij.codeInsight.CodeInsightSettings;
import com.intellij.codeInsight.completion.CodeCompletionHandlerBase;
import com.intellij.codeInsight.completion.CompletionType;
import com.intellij.codeInsight.editorActions.CompletionAutoPopupHandler;
import com.intellij.codeInsight.hint.ParameterInfoControllerBase;
import com.intellij.codeInsight.lookup.LookupElement;
import com.intellij.codeInsight.lookup.LookupManager;
import com.intellij.codeInsight.lookup.impl.LookupImpl;
import com.intellij.ide.impl.HeadlessDataManager;
import com.intellij.openapi.actionSystem.impl.ActionButton;
import com.intellij.openapi.actionSystem.impl.ActionToolbarImpl;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.WriteAction;
import com.intellij.ide.trustedProjects.TrustedProjects;
import com.intellij.openapi.application.impl.ApplicationImpl;
import com.intellij.openapi.command.WriteCommandAction;
import com.intellij.openapi.command.undo.UndoManager;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.editor.EditorMouseHoverPopupManager;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.util.Disposer;
import com.intellij.openapi.vfs.LocalFileSystem;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.psi.PsiDocumentManager;
import com.intellij.testFramework.EditorTestUtil;
import com.intellij.testFramework.HeavyPlatformTestCase;
import com.intellij.testFramework.TestApplicationManager;
import com.intellij.testFramework.TestModeFlags;
import com.intellij.util.system.OS;
import com.intellij.util.ui.UIUtil;
import com.jetbrains.cidr.cpp.toolchains.CPPToolSet;
import com.jetbrains.cidr.cpp.toolchains.CPPToolchains;
import java.awt.Robot;
import java.awt.image.RenderedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import javax.imageio.ImageIO;
import javax.swing.JFrame;
import javax.swing.JTextField;
import net.clovernotebook.ide.Notebook.Kind;

/** Opens notebooks in a real window, and runs them with the compilers of this computer. */
public class NotebookEditorTest extends HeavyPlatformTestCase {
  private static final int PATIENCE = 60_000;
  // A folder for pictures of the windows, to look at.
  private static final String PICTURES = System.getProperty("clover.pictures");

  private Path folder;
  private VirtualFile file;
  private Document document;
  private NotebookEditor editor;
  private JFrame window;

  // Runs go on in the background and show their results on the UI thread.
  @Override
  protected boolean runInDispatchThread() {
    return false;
  }

  @Override
  protected void setUp() throws Exception {
    if (PICTURES != null) Look.showIcons();
    // It listens to all editors once it is there, which would look like a leak of the first test.
    TestApplicationManager.getInstance();
    onEdt(() -> EditorMouseHoverPopupManager.getInstance());
    super.setUp();
    // So that the buttons find their notebook.
    HeadlessDataManager.fallbackToProductionDataManager(getTestRootDisposable());
    if (PICTURES != null) Look.showIcons();
    // Paths with a space, as people have.
    folder = Path.of(getProject().getBasePath());
    write("my wave.h", "static inline double wave(double x) { return x * 2; }\n");
    find("my wave.h");
    if (PICTURES != null) onEdt(() -> Look.use(!getName().contains("Light")));
    onEdt(
        () ->
            WriteAction.run(
                () -> {
                  var toolchains = CPPToolchains.getInstance();
                  if (toolchains.getDefaultToolchain() != null) return;
                  var toolchain = new CPPToolchains.Toolchain(OS.CURRENT);
                  toolchain.setToolSetKind(CPPToolSet.Kind.SYSTEM_UNIX_TOOLSET);
                  toolchain.setName("Default");
                  toolchains.addToolchain(toolchain);
                }));
  }

  private void open(String name, String... cells) throws Exception {
    var list = new StringBuilder();
    for (var cell : cells) {
      var parts = cell.split(":", 2);
      list.append(list.isEmpty() ? "" : ",")
          .append("{\"kind\":\"" + parts[0] + "\",\"source\":")
          .append(new com.google.gson.JsonPrimitive(parts[1]))
          .append("}");
    }
    write(name, "{\"format\":\"clover-c-notebook\",\"version\":1,\"cells\":[" + list + "]}");
    file = find(name);
    onEdt(
        () -> {
          var provider = new NotebookEditorProvider();
          assertTrue(provider.accept(getProject(), file));
          document = FileDocumentManager.getInstance().getDocument(file);
          editor = (NotebookEditor) provider.createEditor(getProject(), file);
          window = new JFrame();
          window.add(editor.getComponent());
          window.setSize(1200, 900);
          window.setVisible(true);
        });
  }

  @Override
  protected void tearDown() throws Exception {
    try {
      onEdt(
          () -> {
            if (window != null) window.dispose();
            if (editor != null) Disposer.dispose(editor);
            // CLion turns this on when it starts, which the test framework takes for a mistake.
            CodeInsightSettings.getInstance().AUTO_POPUP_JAVADOC_INFO =
                new CodeInsightSettings().AUTO_POPUP_JAVADOC_INFO;
          });
    } catch (Throwable error) {
      addSuppressedException(error);
    } finally {
      super.tearDown();
    }
  }

  public void testRunsCellsWithTheFilesOfTheProject() throws Exception {
    open(
        "a notebook.ccnb",
        "markdown:# A wave\nIt is *twice* as high.",
        "declarations:#include \"my wave.h\"\n#include <stdio.h>",
        "code:int count = 1;\nprintf(\"it is %.1f\\n\", wave(2));",
        "code:count++;\nprintf(\"count %d\\n\", count);");
    runAll();
    assertEquals("it is 4.0\n", output(2));
    assertEquals("count 2\n", output(3));
    // A cell goes on where the last one ended.
    run(3);
    assertEquals("count 3\n", output(3));
    until("the result is in the file", () -> text().contains("count 3"));
    picture("run");
  }

  public void testShowsChartsPicturesAndSounds() throws Exception {
    open(
        "charts.cppcnb",
        "code:#include <plot.h>\n#include <cmath>\nfor (int i = 0; i < 60; i++) {\n"
            + "  plot(\"sine\", i / 6.0, std::sin(i / 6.0));\n"
            + "  plot(\"cosine\", i / 6.0, std::cos(i / 6.0));\n}",
        "code:#include <iostream>\nstd::cout << \"done\\n\";");
    runAll();
    until("the chart is in the file", () -> text().contains("\"cosine\""));
    assertEquals("done\n", output(1));
    picture("charts");
  }

  /** The picture that people see before they install the plugin. */
  public void testShowcase() throws Exception {
    if (PICTURES == null) return;
    open(
        "waves.cppcnb",
        "markdown:# Two waves\n\nWhat happens when two waves meet? Run the cells to find out.",
        "declarations:#include <cmath>\n#include <iostream>\n#include <plot.h>\n\n"
            + "double wave(double x, double speed) {\n    return std::sin(x * speed);\n}",
        "code:double highest = 0;\nfor (double x = 0; x < 12; x += 0.05) {\n"
            + "    double sum = wave(x, 2.0) + wave(x, 2.6);\n"
            + "    plot(\"Both waves\", x, sum);\n    highest = std::max(highest, sum);\n}",
        "code:std::cout << \"The highest point is \" << highest << '\\n';");
    runAll();
    onEdt(() -> editor.go(editor.cells().get(3)));
    // No window manager tells the IDE here that the window is in use.
    onEdt(
        () ->
            UIUtil.findComponentsOfType(editor.getComponent(), ActionToolbarImpl.class)
                .forEach(ActionToolbarImpl::updateActionsImmediately));
    until("its button is on", () -> button("Run All Cells").isEnabled());
    picture("showcase");
  }

  public void testAsksForInput() throws Exception {
    open(
        "input.ccnb",
        "code:#include <stdio.h>\nint n = 0;\nprintf(\"How many? \");\nscanf(\"%d\", &n);\n"
            + "printf(\"twice is %d\\n\", 2 * n);");
    onEdt(() -> editor.session().runAll());
    until("it asks", () -> field() != null);
    onEdt(
        () -> {
          field().setText("21");
          field().postActionEvent();
        });
    until("it ended", () -> !editor.session().isRunning());
    assertEquals("How many? 21\ntwice is 42\n", output(0));
  }

  public void testStopsAndShowsMistakes() throws Exception {
    open("wrong.ccnb", "code:int a = b;", "code:for (;;) {}");
    runAll();
    assertTrue(output(0), output(0).contains("error"));
    assertFalse(onEdt(() -> editor.cells().get(0).editor.getMarkupModel().getAllHighlighters())
        .length == 0);
    picture("mistake");
    onEdt(() -> editor.session().run(editor.cells().get(1), false));
    Thread.sleep(1500);
    onEdt(() -> editor.session().stop());
    until("it stopped", () -> !editor.session().isRunning());
  }

  public void testHelpsWhileTyping() throws Exception {
    // With the plain look of the test framework, the list of suggestions closes as it opens.
    onEdt(() -> Look.use(true));
    TestModeFlags.set(
        CompletionAutoPopupHandler.ourTestingAutopopup, true, getTestRootDisposable());
    open(
        "typing.cppcnb",
        "code:#include <string>\nstd::string word = \"hello\";",
        "declarations:/// Twice as much.\nint twice(int number, bool really) { return number * 2; }",
        "code:");
    var cell = editor.cells().get(2);
    onEdt(() -> editor.go(cell));
    // The IDE shows no popups in tests, and closes suggestions that don't show.
    var testing = ApplicationImpl.class.getDeclaredField("myTestModeFlag");
    testing.setAccessible(true);
    TrustedProjects.setProjectTrusted(getProject(), true);
    testing.set(ApplicationManager.getApplication(), false);
    try {
      helpsWhileTyping(cell);
    } finally {
      testing.set(ApplicationManager.getApplication(), true);
    }
  }

  private void helpsWhileTyping(CellView cell) throws Exception {
    type(cell, "word.siz");
    until("it suggests a member", () -> suggestions(cell).contains("size"));
    picture("suggestions");
    onEdt(() -> LookupManager.hideActiveLookup(getProject()));

    replace(cell, "std::vecto");
    // clangd reads the headers of the C++ library in the background first.
    until(
        "it suggests a type",
        () -> {
          if (suggestions(cell).isEmpty())
            CodeCompletionHandlerBase.createHandler(CompletionType.BASIC)
                .invokeCompletion(getProject(), cell.editor);
          return suggestions(cell).contains("vector");
        });
    onEdt(
        () -> {
          var lookup = (LookupImpl) LookupManager.getActiveLookup(cell.editor);
          lookup.setCurrentItem(
              lookup.getItems().stream()
                  .filter(item -> item.getLookupString().equals("vector"))
                  .findFirst()
                  .orElseThrow());
          lookup.finishLookup('\n');
        });
    assertEquals("#include <vector>\nstd::vector", onEdt(cell::source));

    replace(cell, "int a = twice");
    type(cell, "(");
    until("the parameters show", () -> ParameterInfoControllerBase.existsForEditor(cell.editor));
    picture("parameters");
    replace(cell, "int a = missing;");
    until(
        "the mistake shows",
        () -> cell.editor.getMarkupModel().getAllHighlighters().length > 0);
  }

  public void testSaysWhatANameIs() throws Exception {
    open("hover.ccnb", "declarations:/// Twice as much.\nint twice(int n) { return n * 2; }", "code:int a = twice(2);");
    var cell = editor.cells().get(1);
    var said = Typing.ask("textDocument/hover", cell.document, cell.source(), 10);
    assertTrue(String.valueOf(said), String.valueOf(said).contains("Twice as much."));
  }

  private void type(CellView cell, String text) throws Exception {
    for (var c : text.toCharArray())
      onEdt(() -> EditorTestUtil.performTypingAction(cell.editor, c));
  }

  private void replace(CellView cell, String text) throws Exception {
    onEdt(
        () ->
            WriteCommandAction.runWriteCommandAction(
                getProject(),
                () -> {
                  cell.document.setText(text);
                  cell.editor.getCaretModel().moveToOffset(text.length());
                  PsiDocumentManager.getInstance(getProject()).commitAllDocuments();
                }));
  }

  private static List<String> suggestions(CellView cell) {
    return LookupManager.getActiveLookup(cell.editor) instanceof LookupImpl lookup
        ? lookup.getItems().stream().map(LookupElement::getLookupString).toList()
        : List.of();
  }

  public void testEditingSavingAndUndoing() throws Exception {
    open("edit.ccnb", "code:int a = 1;", "code:a++;");
    var before = text();
    onEdt(
        () ->
            WriteCommandAction.runWriteCommandAction(
                getProject(), () -> editor.cells().get(0).document.insertString(0, "// new\n")));
    // At once, before the notebook wrote it by itself.
    onEdt(() -> FileDocumentManager.getInstance().saveAllDocuments());
    assertTrue(disk().contains("// new"));
    onEdt(
        () -> {
          editor.move(editor.cells().get(0), 1);
          editor.add(2, Kind.MARKDOWN);
          editor.remove(editor.cells().get(0));
        });
    assertEquals(2, editor.cells().size());
    onEdt(
        () -> {
          var undo = UndoManager.getInstance(getProject());
          while (undo.isUndoAvailable(editor)) undo.undo(editor);
          editor.store();
        });
    assertEquals(2, editor.cells().size());
    assertEquals(
        List.of("int a = 1;", "a++;"),
        onEdt(() -> editor.cells().stream().map(CellView::source).toList()));
    assertEquals(Notebook.read(before).cells().size(), Notebook.read(text()).cells().size());
  }

  public void testFollowsTheFile() throws Exception {
    open("follow.ccnb", "code:int a = 1;");
    // Such as another branch.
    write("follow.ccnb", disk().replace("a = 1", "b = 2"));
    LocalFileSystem.getInstance().refreshAndFindFileByNioFile(folder.resolve("follow.ccnb"));
    onEdt(() -> file.refresh(false, false));
    until("the change shows", () -> editor.cells().get(0).source().equals("int b = 2;"));
  }

  public void testOpeningChangesNothing() throws Exception {
    open("same.ccnb", "code:int a = 1;");
    Thread.sleep(600);
    assertFalse(FileDocumentManager.getInstance().isFileModified(file));
  }

  // --- Helpers ---

  private void runAll() throws Exception {
    onEdt(() -> editor.session().runAll());
    until("it ended", () -> !editor.session().isRunning());
  }

  private void run(int cell) throws Exception {
    onEdt(() -> editor.session().run(editor.cells().get(cell), editor.isTopToBottom()));
    until("it ended", () -> !editor.session().isRunning());
  }

  private String output(int cell) throws Exception {
    var saved = onEdt(() -> editor.cells().get(cell).output.saved());
    return saved == null ? "" : saved.get("text").getAsString();
  }

  private ActionButton button(String name) {
    return UIUtil.findComponentsOfType(editor.getComponent(), ActionButton.class).stream()
        .filter(one -> name.equals(one.getPresentation().getText()))
        .findFirst()
        .orElseThrow();
  }

  private JTextField field() {
    return UIUtil.findComponentOfType(editor.getComponent(), JTextField.class);
  }

  /** A picture of the window, to look at. */
  private void picture(String name) throws Exception {
    if (PICTURES == null) return;
    Thread.sleep(1500);
    var images =
        new Robot().createMultiResolutionScreenCapture(window.getBounds()).getResolutionVariants();
    ImageIO.write((RenderedImage) images.getLast(), "png", Path.of(PICTURES, name + ".png").toFile());
  }

  private String text() {
    return ApplicationManager.getApplication()
        .runReadAction((com.intellij.openapi.util.Computable<String>) document::getText);
  }

  private String disk() throws IOException {
    return Files.readString(file.toNioPath());
  }

  private void write(String name, String text) throws IOException {
    Files.createDirectories(folder);
    Files.writeString(folder.resolve(name), text);
  }

  private VirtualFile find(String name) {
    return LocalFileSystem.getInstance().refreshAndFindFileByNioFile(folder.resolve(name));
  }

  private interface Work {
    void run() throws Exception;
  }

  private static void onEdt(Work work) throws Exception {
    onEdt(
        () -> {
          work.run();
          return null;
        });
  }

  private static <T> T onEdt(Callable<T> work) throws Exception {
    var result = new Object[2];
    ApplicationManager.getApplication()
        .invokeAndWait(
            () -> {
              try {
                result[0] = work.call();
              } catch (Exception | AssertionError error) {
                result[1] = error;
              }
            });
    if (result[1] instanceof Throwable error) throw new Exception(error);
    @SuppressWarnings("unchecked")
    var value = (T) result[0];
    return value;
  }

  private void until(String what, Callable<Boolean> isSo) throws Exception {
    var end = System.currentTimeMillis() + PATIENCE;
    while (!onEdt(isSo)) {
      if (System.currentTimeMillis() > end) fail("Not yet: " + what);
      Thread.sleep(100);
    }
  }
}
