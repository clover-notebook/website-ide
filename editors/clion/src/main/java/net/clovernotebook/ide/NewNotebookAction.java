package net.clovernotebook.ide;

import com.intellij.ide.actions.CreateFileFromTemplateAction;
import com.intellij.ide.actions.CreateFileFromTemplateDialog;
import com.intellij.openapi.fileEditor.OpenFileDescriptor;
import com.intellij.openapi.project.Project;
import com.intellij.psi.PsiDirectory;
import com.intellij.psi.PsiFile;
import com.intellij.psi.PsiFileFactory;
import org.jetbrains.annotations.NotNull;

/** Adds "C/C++ Notebook" to the New menu of a folder. */
public final class NewNotebookAction extends CreateFileFromTemplateAction {
  @Override
  protected void buildDialog(
      @NotNull Project project,
      @NotNull PsiDirectory directory,
      @NotNull CreateFileFromTemplateDialog.Builder builder) {
    var icon = NotebookFileType.INSTANCE.getIcon();
    builder
        .setTitle("New Notebook")
        .addKind("C notebook", icon, "ccnb")
        .addKind("C++ notebook", icon, "cppcnb");
  }

  // Clover Notebook reads an empty file as an empty notebook, so there is no template.
  @Override
  protected PsiFile createFile(String name, String extension, PsiDirectory directory) {
    var ending = "." + extension;
    var file =
        PsiFileFactory.getInstance(directory.getProject())
            .createFileFromText(
                name.endsWith(ending) ? name : name + ending, NotebookFileType.INSTANCE, "");
    var added = (PsiFile) directory.add(file);
    new OpenFileDescriptor(directory.getProject(), added.getVirtualFile()).navigate(true);
    return added;
  }

  @Override
  protected String getActionName(PsiDirectory directory, @NotNull String name, String template) {
    return "Create notebook " + name;
  }
}
