package net.clovernotebook.ide;

import com.intellij.json.JsonLanguage;
import com.intellij.openapi.fileTypes.LanguageFileType;
import com.intellij.openapi.util.IconLoader;
import javax.swing.Icon;
import org.jetbrains.annotations.NotNull;

/** Notebooks in C (.ccnb) and C++ (.cppcnb). Both are JSON. */
public final class NotebookFileType extends LanguageFileType {
  public static final NotebookFileType INSTANCE = new NotebookFileType();
  private static final Icon ICON =
      IconLoader.getIcon("/icons/notebook.svg", NotebookFileType.class);

  private NotebookFileType() {
    super(JsonLanguage.INSTANCE);
  }

  @Override
  public @NotNull String getName() {
    return "Clover Notebook";
  }

  @Override
  public @NotNull String getDescription() {
    return "Clover Notebook";
  }

  @Override
  public @NotNull String getDefaultExtension() {
    return "ccnb";
  }

  @Override
  public Icon getIcon() {
    return ICON;
  }
}
