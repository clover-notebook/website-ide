package net.clovernotebook.ide;

import com.intellij.openapi.fileEditor.FileDocumentManager;
import com.intellij.openapi.fileEditor.FileEditor;
import com.intellij.openapi.fileEditor.FileEditorPolicy;
import com.intellij.openapi.fileEditor.FileEditorProvider;
import com.intellij.openapi.project.DumbAware;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.ui.jcef.JBCefApp;
import org.jetbrains.annotations.NotNull;

/** Opens notebooks with Clover Notebook, with their text in a second tab. */
public final class NotebookEditorProvider implements FileEditorProvider, DumbAware {
  @Override
  public boolean accept(@NotNull Project project, @NotNull VirtualFile file) {
    return file.getFileType() == NotebookFileType.INSTANCE && JBCefApp.isSupported();
  }

  @Override
  public @NotNull FileEditor createEditor(@NotNull Project project, @NotNull VirtualFile file) {
    var document = FileDocumentManager.getInstance().getDocument(file);
    if (document == null) throw new IllegalStateException("Not a text file: " + file.getPath());
    return new NotebookEditor(project, file, document);
  }

  @Override
  public @NotNull String getEditorTypeId() {
    return "clover-notebook";
  }

  @Override
  public @NotNull FileEditorPolicy getPolicy() {
    return FileEditorPolicy.PLACE_BEFORE_DEFAULT_EDITOR;
  }
}
