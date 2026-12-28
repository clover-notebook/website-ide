package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.project.ProjectUtil;
import com.intellij.openapi.roots.ProjectFileIndex;
import com.intellij.openapi.vfs.VfsUtilCore;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.openapi.vfs.VirtualFileVisitor;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;
import org.jetbrains.annotations.NotNull;

/** The folder of files that belong to a notebook, and their paths in it. */
final class ProjectFiles {
  // What a notebook gets of a large project. The files nearest to it come first.
  private static final int MOST_FILES = 1500;
  private static final int MOST_FOUND = 20_000;
  private static final long LARGEST_FILE = 4 * 1024 * 1024;
  private static final long MOST_BYTES = 24 * 1024 * 1024;
  private static final Pattern SKIPPED =
      Pattern.compile(
          "\\..+|node_modules|build|cmake-build-.*|out|dist|target|CMakeFiles");
  private static final Pattern CODE =
      Pattern.compile(".*\\.(c|h|cc|cpp|cxx|hh|hpp|hxx|inl|ipp|tpp)", Pattern.CASE_INSENSITIVE);

  private final VirtualFile notebook;
  private final VirtualFile root;
  // Outside of the project, only the files beside the notebook. Its folder could be a whole disk.
  private final boolean everything;

  ProjectFiles(Project project, VirtualFile notebook) {
    this.notebook = notebook;
    var folder = ProjectUtil.guessProjectDir(project);
    var content = ProjectFileIndex.getInstance(project).getContentRootForFile(notebook, false);
    if (folder == null || !VfsUtilCore.isAncestor(folder, notebook, true)) folder = content;
    everything = folder != null;
    root = everything ? folder : notebook.getParent();
  }

  VirtualFile root() {
    return root;
  }

  /** Null if it is not in the folder. */
  String pathOf(VirtualFile file) {
    return VfsUtilCore.getRelativePath(file, root);
  }

  /** Whether the notebook gets the file at this address, which may not exist anymore. */
  boolean includes(String address) {
    var start = root.getPath().replaceAll("/$", "") + "/";
    if (!address.startsWith(start) || address.equals(notebook.getPath())) return false;
    var steps = address.substring(start.length()).split("/");
    for (var step : steps) if (SKIPPED.matcher(step).matches()) return false;
    return everything || steps.length == 1;
  }

  /** The files as the page wants them. */
  JsonArray readAll() {
    var found = new ArrayList<VirtualFile>();
    VfsUtilCore.visitChildrenRecursively(
        root,
        new VirtualFileVisitor<Void>(VirtualFileVisitor.NO_FOLLOW_SYMLINKS) {
          @Override
          public boolean visitFile(@NotNull VirtualFile file) {
            if (file.equals(root)) return true;
            if (SKIPPED.matcher(file.getName()).matches() || found.size() >= MOST_FOUND)
              return false;
            if (file.isDirectory()) return everything;
            if (!file.equals(notebook)) found.add(file);
            return true;
          }
        });
    var folder = notebook.getParent();
    found.sort(Comparator.comparingInt(file -> rank(folder, file)));
    return read(found, MOST_FILES);
  }

  private static int rank(VirtualFile folder, VirtualFile file) {
    var path = VfsUtilCore.findRelativePath(folder, file, '/');
    var steps = path == null ? 50 : path.split("/").length;
    return steps + (CODE.matcher(file.getName()).matches() ? 0 : 100);
  }

  /** Reads files, with what is typed but not saved yet. */
  JsonArray read(List<VirtualFile> files, int most) {
    var result = new JsonArray();
    long bytes = 0;
    for (var file : files) {
      if (result.size() == most) break;
      if (file.isDirectory() || file.getLength() > LARGEST_FILE) continue;
      try {
        var data = Base64.getEncoder().encodeToString(contents(file));
        if (bytes + data.length() > MOST_BYTES) continue;
        bytes += data.length();
        var entry = new JsonObject();
        entry.addProperty("path", pathOf(file));
        entry.addProperty("base64", data);
        result.add(entry);
      } catch (IOException error) {
        // It went away meanwhile, or can't be read. The notebook works without it.
      }
    }
    return result;
  }

  private static byte[] contents(VirtualFile file) throws IOException {
    var documents = FileDocumentManager.getInstance();
    var open = documents.getCachedDocument(file);
    return open != null && documents.isDocumentUnsaved(open)
        ? open.getImmutableCharSequence().toString().getBytes(StandardCharsets.UTF_8)
        : file.contentsToByteArray();
  }
}
