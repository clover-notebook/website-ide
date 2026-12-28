package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.intellij.ide.BrowserUtil;
import com.intellij.ide.trustedProjects.TrustedProjects;
import com.intellij.ide.ui.LafManagerListener;
import com.intellij.notification.NotificationGroupManager;
import com.intellij.notification.NotificationType;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.application.ModalityState;
import com.intellij.openapi.application.ReadAction;
import com.intellij.openapi.command.WriteCommandAction;
import com.intellij.openapi.command.undo.DocumentReference;
import com.intellij.openapi.command.undo.DocumentReferenceManager;
import com.intellij.openapi.command.undo.DocumentReferenceProvider;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.editor.Document;
import com.intellij.openapi.editor.event.DocumentEvent;
import com.intellij.openapi.editor.event.DocumentListener;
import com.intellij.openapi.fileChooser.FileChooserFactory;
import com.intellij.openapi.fileChooser.FileSaverDescriptor;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.fileEditor.FileDocumentManagerListener;
import com.intellij.openapi.fileEditor.FileEditor;
import com.intellij.openapi.fileEditor.FileEditorManager;
import com.intellij.openapi.fileEditor.FileEditorState;
import com.intellij.openapi.fileEditor.OpenFileDescriptor;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Disposer;
import com.intellij.openapi.util.UserDataHolderBase;
import com.intellij.openapi.vfs.ReadonlyStatusHandler;
import com.intellij.openapi.vfs.VfsUtil;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.openapi.vfs.VirtualFileManager;
import com.intellij.openapi.vfs.newvfs.BulkFileListener;
import com.intellij.openapi.vfs.newvfs.events.VFileEvent;
import com.intellij.openapi.vfs.newvfs.events.VFileMoveEvent;
import com.intellij.openapi.vfs.newvfs.events.VFilePropertyChangeEvent;
import com.intellij.ui.ColorUtil;
import com.intellij.ui.JBColor;
import com.intellij.ui.jcef.JBCefBrowser;
import com.intellij.ui.jcef.JBCefBrowserBase;
import com.intellij.ui.jcef.JBCefJSQuery;
import com.intellij.util.Alarm;
import com.intellij.util.concurrency.AppExecutorUtil;
import com.intellij.util.ui.UIUtil;
import java.beans.PropertyChangeListener;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.swing.JComponent;
import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.handler.CefLoadHandlerAdapter;
import org.jetbrains.annotations.NotNull;

/**
 * Shows a notebook with Clover Notebook's own page. The IDE owns the file as a document, so saving,
 * undoing, Git and comparing work as for any other file. docs/editors.md describes the messages.
 */
final class NotebookEditor extends UserDataHolderBase
    implements FileEditor, DocumentReferenceProvider {
  private static final Logger LOG = Logger.getInstance(NotebookEditor.class);
  private static final int FILE_PAUSE = 250;

  private final Project project;
  private final VirtualFile file;
  private final Document document;
  private final ProjectFiles files;
  final JBCefBrowser browser = new JBCefBrowser();
  private final Alarm alarm = new Alarm(this);
  private final Set<String> changed = new LinkedHashSet<>();
  // What the page has.
  private String text;
  private boolean started;
  private volatile boolean disposed;

  NotebookEditor(Project project, VirtualFile file, Document document) {
    this.project = project;
    this.file = file;
    this.document = document;
    files = new ProjectFiles(project, file);
    text = document.getText();
    Disposer.register(this, browser);
    // Instead of a white flash before the page is there.
    browser.setPageBackgroundColor("#" + ColorUtil.toHex(UIUtil.getPanelBackground()));
    connectPage();
    follow();
    browser.loadURL(
        ApplicationManager.getApplication().getService(PageServer.class).address());
  }

  // --- The page ---

  private void connectPage() {
    var query = JBCefJSQuery.create((JBCefBrowserBase) browser);
    Disposer.register(this, query);
    query.addHandler(
        message -> {
          onEdt(() -> receive(JsonParser.parseString(message).getAsJsonObject()));
          return null;
        });
    browser
        .getJBCefClient()
        .addLoadHandler(
            new CefLoadHandlerAdapter() {
              @Override
              public void onLoadEnd(CefBrowser cef, CefFrame frame, int status) {
                if (!frame.isMain()) return;
                run("connect((message) => {" + query.inject("message") + "})");
              }
            },
            browser.getCefBrowser());
  }

  void run(String script) {
    var cef = browser.getCefBrowser();
    cef.executeJavaScript(script, cef.getURL(), 0);
  }

  private void send(JsonObject message) {
    run("receive(" + message + ")");
  }

  private static JsonObject message(String type) {
    var message = new JsonObject();
    message.addProperty("type", type);
    return message;
  }

  private void receive(JsonObject message) {
    try {
      switch (message.get("type").getAsString()) {
        case "ready" -> open();
        case "edit" -> edit(message.get("text").getAsString());
        case "flushed" -> {
          if (!message.has("text")) return;
          edit(message.get("text").getAsString());
          FileDocumentManager.getInstance().saveDocument(document);
        }
        case "save" -> FileDocumentManager.getInstance().saveDocument(document);
        case "close" -> FileEditorManager.getInstance(project).closeFile(file);
        case "settings", "libraries" -> {
          var name = message.get("type").getAsString();
          memory().keep(name, message.get(name));
        }
        case "show" -> show(message);
        case "write" -> write(message);
        case "rename" -> rename(message.get("to").getAsString());
        case "download" -> download(message);
        case "browse" -> {
          var url = message.get("url").getAsString();
          if (url.matches("https?://.*")) BrowserUtil.browse(url);
        }
        case "key" -> Keys.press(message, getComponent());
        default -> {}
      }
    } catch (IOException error) {
      LOG.info(error);
      say(error.getMessage());
    }
  }

  private static Memory memory() {
    return ApplicationManager.getApplication().getService(Memory.class);
  }

  // --- Messages ---

  private void open() {
    started = false;
    ReadAction.nonBlocking(files::readAll)
        .expireWith(this)
        .finishOnUiThread(ModalityState.nonModal(), this::open)
        .submit(AppExecutorUtil.getAppExecutorService());
  }

  private void open(JsonArray others) {
    text = document.getText();
    started = true;
    var message = message("open");
    message.addProperty("path", files.pathOf(file));
    message.addProperty("text", text);
    message.add("files", others);
    message.addProperty("scheme", scheme());
    for (var name : List.of("settings", "libraries")) {
      var kept = memory().read(name);
      if (kept != null) message.add(name, kept);
    }
    if (!TrustedProjects.isProjectTrusted(project)) message.addProperty("untrusted", true);
    send(message);
  }

  private void edit(String next) throws IOException {
    text = next;
    var change = SmallestChange.between(document.getImmutableCharSequence(), next);
    if (change == null) return;
    var state = ReadonlyStatusHandler.getInstance(project).ensureFilesWritable(List.of(file));
    if (state.hasReadonlyFiles()) throw new IOException("The notebook is read-only.");
    WriteCommandAction.runWriteCommandAction(
        project,
        "Edit Notebook",
        null,
        () -> document.replaceString(change.from(), change.to(), change.text()));
  }

  private void show(JsonObject message) throws IOException {
    var other = find(message.get("path").getAsString());
    if (other == null) return;
    var line = message.has("line") ? message.get("line").getAsInt() - 1 : -1;
    var column = message.has("column") ? message.get("column").getAsInt() - 1 : 0;
    new OpenFileDescriptor(project, other, line, column).navigate(true);
  }

  private void write(JsonObject message) throws IOException {
    var path = message.get("path").getAsString();
    var bytes = Base64.getDecoder().decode(message.get("base64").getAsString());
    var target = pathInside(path);
    // The page does not know every file of a large project.
    if (message.get("created").getAsBoolean()) target = free(target);
    var name = target.getFileName().toString();
    var parent = target.getParent();
    var written =
        WriteCommandAction.writeCommandAction(project)
            .withName("Keep File")
            .compute(
                () -> {
                  var folder = VfsUtil.createDirectoryIfMissing(parent.toString());
                  if (folder == null) throw new IOException(parent + " could not be created.");
                  var other = folder.findChild(name);
                  if (other == null) other = folder.createChildData(this, name);
                  var open = FileDocumentManager.getInstance().getCachedDocument(other);
                  // Keeps what is typed there but not saved in its Undo.
                  if (open != null)
                    open.setText(
                        new String(bytes, StandardCharsets.UTF_8).replace("\r\n", "\n"));
                  else other.setBinaryContent(bytes);
                  return other;
                });
    if (message.get("show").getAsBoolean())
      new OpenFileDescriptor(project, written).navigate(true);
  }

  private static Path free(Path path) {
    var name = path.getFileName().toString();
    var dot = name.lastIndexOf('.');
    var stem = dot > 0 ? name.substring(0, dot) : name;
    var extension = dot > 0 ? name.substring(dot) : "";
    var next = path;
    for (var i = 2; Files.exists(next); i++)
      next = path.resolveSibling(stem + "-" + i + extension);
    return next;
  }

  private void rename(String to) throws IOException {
    var name = pathInside(to).getFileName().toString();
    if (Files.exists(pathInside(to))) {
      // Shows the notebook under the name that it still has.
      browser.getCefBrowser().reload();
      throw new IOException("There is already a file named " + name + ".");
    }
    WriteCommandAction.writeCommandAction(project)
        .withName("Rename Notebook")
        .run(() -> file.rename(this, name));
  }

  private void download(JsonObject message) throws IOException {
    var descriptor = new FileSaverDescriptor("Save", "Choose where to save the file.");
    var target =
        FileChooserFactory.getInstance()
            .createSaveFileDialog(descriptor, project)
            .save(file.getParent(), message.get("name").getAsString());
    if (target == null) return;
    var bytes = Base64.getDecoder().decode(message.get("base64").getAsString());
    Files.write(target.getFile().toPath(), bytes);
    target.getVirtualFile(true);
  }

  /** Refuses paths that leave the folder. */
  private Path pathInside(String path) throws IOException {
    var root = files.root().toNioPath();
    var target = root.resolve(path).normalize();
    if (!target.startsWith(root) || target.equals(root))
      throw new IOException("\"" + path + "\" is outside of the project.");
    return target;
  }

  private VirtualFile find(String path) throws IOException {
    return VfsUtil.findFile(pathInside(path), true);
  }

  private void say(String problem) {
    NotificationGroupManager.getInstance()
        .getNotificationGroup("Clover Notebook")
        .createNotification(problem, NotificationType.ERROR)
        .notify(project);
  }

  // --- What happens outside of the page ---

  private void follow() {
    document.addDocumentListener(
        new DocumentListener() {
          @Override
          public void documentChanged(@NotNull DocumentEvent event) {
            var now = document.getText();
            if (!started || now.equals(text)) return;
            text = now;
            var message = message("text");
            message.addProperty("text", now);
            send(message);
          }
        },
        this);
    var application = ApplicationManager.getApplication();
    com.intellij.openapi.editor.EditorFactory.getInstance()
        .getEventMulticaster()
        .addDocumentListener(
            new DocumentListener() {
              @Override
              public void documentChanged(@NotNull DocumentEvent event) {
                if (event.getDocument() == document) return;
                var other = FileDocumentManager.getInstance().getFile(event.getDocument());
                if (other != null) onEdt(() -> fileChanged(other.getPath()));
              }
            },
            this);
    var bus = application.getMessageBus().connect(this);
    bus.subscribe(
        VirtualFileManager.VFS_CHANGES,
        new BulkFileListener() {
          @Override
          public void after(@NotNull List<? extends VFileEvent> events) {
            for (var event : events) {
              fileChanged(event.getPath());
              if (event instanceof VFileMoveEvent move) fileChanged(move.getOldPath());
              if (event instanceof VFilePropertyChangeEvent change && change.isRename())
                fileChanged(change.getOldPath());
            }
          }
        });
    // The IDE can't wait for the page while it saves. So if the page has words that it didn't send
    // yet, the notebook is saved once more.
    bus.subscribe(
        FileDocumentManagerListener.TOPIC,
        new FileDocumentManagerListener() {
          @Override
          public void beforeAllDocumentsSaving() {
            if (!started) return;
            var message = message("flush");
            message.addProperty("id", 0);
            send(message);
          }
        });
    bus.subscribe(
        LafManagerListener.TOPIC,
        (LafManagerListener)
            manager -> {
              var message = message("scheme");
              message.addProperty("scheme", scheme());
              send(message);
            });
  }

  private void fileChanged(String path) {
    if (!started || !files.includes(path)) return;
    changed.add(path);
    alarm.cancelAllRequests();
    alarm.addRequest(this::sendChanged, FILE_PAUSE);
  }

  private void sendChanged() {
    var paths = List.copyOf(changed);
    changed.clear();
    ReadAction.nonBlocking(() -> changes(paths))
        .expireWith(this)
        .finishOnUiThread(ModalityState.nonModal(), this::send)
        .submit(AppExecutorUtil.getAppExecutorService());
  }

  private JsonObject changes(Collection<String> paths) {
    var removed = new JsonArray();
    var there = new ArrayList<VirtualFile>();
    var root = files.root();
    for (var path : paths) {
      var relative = path.substring(root.getPath().length()).replaceFirst("^/", "");
      var other = root.findFileByRelativePath(relative);
      if (other == null) removed.add(relative);
      else if (!other.isDirectory()) there.add(other);
    }
    var message = message("files");
    message.add("changed", files.read(there, there.size()));
    message.add("removed", removed);
    return message;
  }

  private static String scheme() {
    return JBColor.isBright() ? "light" : "dark";
  }

  // The IDE lets nothing change its files while a dialog is open.
  private void onEdt(Runnable action) {
    ApplicationManager.getApplication()
        .invokeLater(action, ModalityState.nonModal(), ignored -> disposed);
  }

  // --- What the IDE asks ---

  @Override
  public Collection<DocumentReference> getDocumentReferences() {
    return List.of(DocumentReferenceManager.getInstance().create(document));
  }

  @Override
  public @NotNull JComponent getComponent() {
    return browser.getComponent();
  }

  @Override
  public JComponent getPreferredFocusedComponent() {
    return browser.getCefBrowser().getUIComponent() instanceof JComponent component
        ? component
        : browser.getComponent();
  }

  @Override
  public @NotNull String getName() {
    return "Notebook";
  }

  @Override
  public VirtualFile getFile() {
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
  public void addPropertyChangeListener(@NotNull PropertyChangeListener listener) {}

  @Override
  public void removePropertyChangeListener(@NotNull PropertyChangeListener listener) {}

  @Override
  public void dispose() {
    disposed = true;
  }
}
