package net.clovernotebook.ide;

import com.intellij.openapi.components.PersistentStateComponent;
import com.intellij.openapi.components.Service;
import com.intellij.openapi.components.State;
import com.intellij.openapi.components.Storage;
import com.intellij.openapi.project.Project;
import com.intellij.util.xmlb.XmlSerializerUtil;
import org.jetbrains.annotations.NotNull;

/** How the notebooks of a project are built and run. Never rename a field: files have it. */
@Service(Service.Level.PROJECT)
@State(name = "CloverNotebook", storages = @Storage("clover-notebook.xml"))
public final class NotebookSettings implements PersistentStateComponent<NotebookSettings> {
  static final String[] C = {
    "c23", "c17", "c11", "c99", "c90", "gnu23", "gnu17", "gnu11", "gnu99", "gnu90"
  };
  static final String[] CPP = {
    "c++26", "c++23", "c++20", "c++17", "c++14", "c++11", "c++03", "c++98", "gnu++26", "gnu++23",
    "gnu++20", "gnu++17", "gnu++14", "gnu++11", "gnu++03", "gnu++98"
  };

  /** How many warnings the compiler gives, as in src/strictness.ts. */
  public enum Warnings {
    RELAXED("Only likely mistakes", "-Wno-switch -Wno-dangling-else"),
    BALANCED("-Wall", "-Wall"),
    STRICT("-Wall -Wextra", "-Wall -Wextra"),
    EXPERT(
        "-Wall -Wextra -Wpedantic -Wconversion", "-Wall -Wextra -Wpedantic -Wconversion -Wshadow");

    final String title;
    final String options;

    Warnings(String title, String options) {
      this.title = title;
      this.options = options;
    }

    @Override
    public String toString() {
      return title;
    }
  }

  /** Null is the default one of CLion. */
  public String toolchain;

  public String cStandard = "c17";
  public String cppStandard = "c++23";
  public Warnings warnings = Warnings.RELAXED;
  public String optimization = "0";
  public boolean sanitizers;
  public String compilerOptions = "";
  public String linkerOptions = "";
  public String programArguments = "";

  /** Empty is the project folder. */
  public String workingDirectory = "";

  public boolean checkWhileTyping = true;

  static NotebookSettings of(Project project) {
    return project.getService(NotebookSettings.class);
  }

  @Override
  public NotebookSettings getState() {
    return this;
  }

  @Override
  public void loadState(@NotNull NotebookSettings state) {
    XmlSerializerUtil.copyBean(state, this);
  }
}
