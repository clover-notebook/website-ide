package net.clovernotebook.ide;

import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.WriteAction;
import com.intellij.openapi.command.WriteCommandAction;
import com.intellij.openapi.command.undo.UndoManager;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.util.Disposer;
import com.intellij.openapi.vfs.LocalFileSystem;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.psi.PsiManager;
import com.intellij.testFramework.HeavyPlatformTestCase;
import com.intellij.testFramework.common.ThreadLeakTracker;
import java.awt.Robot;
import java.awt.event.KeyEvent;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.Callable;
import javax.swing.JFrame;
import org.cef.browser.CefBrowser;
import org.cef.handler.CefDisplayHandlerAdapter;

/** Opens notebooks in a real window with the browser of the IDE, and types with real keys. */
public class NotebookEditorTest extends HeavyPlatformTestCase {
  private static final int PATIENCE = 60_000;

  private Path folder;
  private VirtualFile file;
  private Document document;
  private NotebookEditor editor;
  private JFrame window;
  private volatile String page = "";

  // The page only goes on while the IDE does.
  @Override
  protected boolean runInDispatchThread() {
    return false;
  }

  @Override
  protected void setUp() throws Exception {
    super.setUp();
    // The web server and the browser of the IDE stay until the end.
    ThreadLeakTracker.longRunningThreadCreated(
        ApplicationManager.getApplication(), "idle-timeout-task", "HTTP-Dispatcher");
    // Paths with a space, as people have.
    folder = Path.of(getProject().getBasePath());
    write("my wave.h", "static inline double wave(double x) { return x * 2; }\n");
    write(
        "a notebook.ccnb",
        """
        {"format":"clover-c-notebook","version":1,"cells":[{"kind":"code",\
        "source":"#include \\"my wave.h\\"\\nprintf(\\"it is %.1f\\\\n\\", wave(2));"}]}""");
    find("my wave.h");
    file = find("a notebook.ccnb");
    onEdt(
        () -> {
          var provider = new NotebookEditorProvider();
          assertTrue(provider.accept(getProject(), file));
          document = FileDocumentManager.getInstance().getDocument(file);
          editor = (NotebookEditor) provider.createEditor(getProject(), file);
          window = new JFrame();
          window.add(editor.getComponent());
          window.setSize(1200, 800);
          window.setVisible(true);
        });
    // The title of the wrapper tells the test what the notebook shows.
    var titles =
        new CefDisplayHandlerAdapter() {
          @Override
          public void onTitleChange(CefBrowser browser, String title) {
            page = title;
          }
        };
    editor.browser.getJBCefClient().addDisplayHandler(titles, editor.browser.getCefBrowser());
    until(
        "the page shows the notebook",
        () -> {
          editor.run(
              """
              window.watching ??= setInterval(() => {
                document.title = [...frame.contentDocument.querySelectorAll(".cm-content")]
                  .map((cell) => cell.innerText).join(" | ");
              }, 50);""");
          return page.contains("wave(2)");
        });
  }

  @Override
  protected void tearDown() throws Exception {
    try {
      onEdt(
          () -> {
            if (window != null) window.dispose();
            if (editor != null) Disposer.dispose(editor);
          });
    } catch (Throwable error) {
      addSuppressedException(error);
    } finally {
      super.tearDown();
    }
  }

  public void testRunsWithTheFilesOfTheProject() throws Exception {
    click("Run All");
    until("the result is in the file", () -> text().contains("it is 4.0"));
    // The program reads what is typed in the IDE, also before it is saved.
    var header = find("my wave.h");
    onEdt(
        () ->
            WriteAction.run(
                () ->
                    FileDocumentManager.getInstance()
                        .getDocument(header)
                        .setText("static inline double wave(double x) { return x * 3; }\n")));
    Thread.sleep(1000);
    click("Run All");
    until("the new header is used", () -> text().contains("it is 6.0"));
  }

  public void testTypingSavingAndUndoing() throws Exception {
    var before = text();
    focusCode();
    press(KeyEvent.VK_CONTROL, KeyEvent.VK_END);
    press(KeyEvent.VK_X);
    press(KeyEvent.VK_Y);
    // At once, before the page sent the text by itself.
    onEdt(() -> FileDocumentManager.getInstance().saveAllDocuments());
    until("what was typed is on the disk", () -> disk().contains("wave(2));xy"));

    onEdt(
        () -> {
          var undo = UndoManager.getInstance(getProject());
          while (undo.isUndoAvailable(editor)) undo.undo(editor);
        });
    assertEquals(before, text());
    until("the page follows Undo", () -> !page.contains("xy"));
    onEdt(
        () ->
            WriteAction.run(
                () -> document.setText(document.getText().replace("wave(2)", "wave(7)"))));
    until("the page follows other changes", () -> page.contains("wave(7)"));
  }

  public void testShortcutsReachThePageFirst() throws Exception {
    focusCode();
    press(KeyEvent.VK_CONTROL, KeyEvent.VK_END);
    press(KeyEvent.VK_CONTROL, KeyEvent.VK_SLASH);
    until("Ctrl+/ comments", () -> text().contains("// printf"));
    press(KeyEvent.VK_CONTROL, KeyEvent.VK_Z);
    until("Ctrl+Z undoes in the page", () -> !text().contains("// printf"));
    press(KeyEvent.VK_SHIFT, KeyEvent.VK_ENTER);
    until("Shift+Enter runs", () -> text().contains("it is 4.0"));
  }

  public void testKeepsFilesOnlyInsideTheProject() throws Exception {
    var message = message("write");
    message.addProperty("path", "results/made.txt");
    message.addProperty("base64", "aGVsbG8=");
    message.addProperty("created", true);
    message.addProperty("show", false);
    fromPage(message);
    var made = folder.resolve("results/made.txt");
    until("it is kept", () -> Files.exists(made) && Files.readString(made).equals("hello"));
    // Never over a file that the page didn't know.
    fromPage(message);
    until("a second one", () -> Files.exists(folder.resolve("results/made-2.txt")));

    message.addProperty("path", "../outside.txt");
    fromPage(message);
    Thread.sleep(500);
    assertFalse(Files.exists(folder.resolveSibling("outside.txt")));
  }

  public void testRenamesBetweenCAndCpp() throws Exception {
    focusCode();
    press(KeyEvent.VK_CONTROL, KeyEvent.VK_END);
    press(KeyEvent.VK_X);
    until("the page has the key", () -> page.contains("wave(2));x"));
    click("C++");
    until("the file has its new name", () -> file.getName().equals("a notebook.cppcnb"));
    until("with the last words", () -> text().contains("wave(2));x"));
    assertTrue(file.isValid());
  }

  public void testMakesNewNotebooks() throws Exception {
    onEdt(
        () -> {
          var directory = PsiManager.getInstance(getProject()).findDirectory(file.getParent());
          WriteCommandAction.runWriteCommandAction(
              getProject(),
              () -> {
                new NewNotebookAction().createFile("first", "ccnb", directory);
                new NewNotebookAction().createFile("second.cppcnb", "cppcnb", directory);
              });
        });
    until("both are there", () -> Files.exists(folder.resolve("first.ccnb")));
    assertTrue(Files.exists(folder.resolve("second.cppcnb")));
  }

  public void testRemembersSettings() throws Exception {
    var message = message("settings");
    var settings = new JsonObject();
    settings.addProperty("theme", "dark");
    message.add("settings", settings);
    fromPage(message);
    var memory = ApplicationManager.getApplication().getService(Memory.class);
    until("they are kept", () -> settings.equals(memory.read("settings")));
  }

  // --- Helpers ---

  private String text() throws Exception {
    var result = new String[1];
    onEdt(() -> result[0] = document.getText());
    return result[0];
  }

  private String disk() throws IOException {
    return Files.readString(file.toNioPath());
  }

  private void click(String button) {
    editor.run(
        "[...frame.contentDocument.querySelectorAll('button')].find((button) =>"
            + " button.textContent.trim() === "
            + new JsonPrimitive(button)
            + ").click()");
  }

  private void focusCode() throws Exception {
    onEdt(() -> editor.getPreferredFocusedComponent().requestFocusInWindow());
    editor.run("frame.focus(); frame.contentDocument.querySelector('.cm-content').focus()");
    Thread.sleep(500);
  }

  private void press(int... keys) throws Exception {
    var robot = new Robot();
    for (var key : keys) robot.keyPress(key);
    for (var i = keys.length - 1; i >= 0; i--) robot.keyRelease(keys[i]);
    robot.delay(30);
  }

  private void fromPage(JsonObject message) {
    editor.run("send(JSON.stringify(" + message + "))");
  }

  private static JsonObject message(String type) {
    var message = new JsonObject();
    message.addProperty("type", type);
    return message;
  }

  private void write(String name, String text) throws IOException {
    Files.createDirectories(folder);
    Files.writeString(folder.resolve(name), text);
  }

  private VirtualFile find(String name) {
    return LocalFileSystem.getInstance().refreshAndFindFileByNioFile(folder.resolve(name));
  }

  private static void onEdt(Runnable action) {
    ApplicationManager.getApplication().invokeAndWait(action);
  }

  private static void until(String what, Callable<Boolean> done) throws Exception {
    var end = System.currentTimeMillis() + PATIENCE;
    while (!done.call()) {
      if (System.currentTimeMillis() > end) fail("Waited too long until " + what);
      Thread.sleep(50);
    }
  }
}
