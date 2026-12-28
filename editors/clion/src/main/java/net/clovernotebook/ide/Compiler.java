package net.clovernotebook.ide;

import com.intellij.execution.ExecutionException;
import com.intellij.execution.configurations.GeneralCommandLine;
import com.intellij.execution.configurations.PathEnvironmentVariableUtil;
import com.intellij.execution.process.CapturingProcessHandler;
import com.intellij.openapi.progress.ProgressIndicator;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.SystemInfo;
import com.jetbrains.cidr.cpp.toolchains.CPPEnvironment;
import com.jetbrains.cidr.cpp.toolchains.CPPToolSet;
import com.jetbrains.cidr.cpp.toolchains.CPPToolchains;
import com.jetbrains.cidr.lang.toolchains.CidrToolEnvironment;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.jetbrains.annotations.Nullable;

/** GCC or Clang of a toolchain of CLion, and what it can do. */
/** `headers` is the folder with the headers that belong to the compiler itself. */
record Compiler(
    CPPEnvironment environment, String path, boolean clang, String target, String headers) {
  record Said(boolean failed, String text) {}

  private static final Map<String, String[]> ABOUT = new ConcurrentHashMap<>();
  private static final Pattern CLANG = Pattern.compile("\\bclang version \\d");

  static List<String> toolchains() {
    return CPPToolchains.getInstance().getToolchains().stream()
        .map(CPPToolchains.Toolchain::getName)
        .toList();
  }

  /** The chosen toolchain, or the default one if there is no such name anymore. */
  static String nameOf(@Nullable String chosen) {
    var toolchain = CPPToolchains.getInstance().getToolchainByNameOrDefault(chosen);
    return toolchain == null ? null : toolchain.getName();
  }

  /** Not on the UI thread: the first time, it asks the compiler about itself. */
  static Compiler of(@Nullable String chosen, boolean cpp, Project project, Path folder)
      throws Plan.Refused {
    var toolchain = CPPToolchains.getInstance().getToolchainByNameOrDefault(chosen);
    if (toolchain == null)
      throw new Plan.Refused(
          "There is no toolchain yet. Add one in Settings | Build, Execution, Deployment |"
              + " Toolchains.");
    var name = toolchain.getName();
    var kind = toolchain.getToolSetKind();
    if (kind == CPPToolSet.Kind.MSVC)
      throw new Plan.Refused(
          "Notebooks need GCC or Clang, and “" + name + "” is Visual Studio. Choose another"
              + " toolchain above the notebook. CLion comes with MinGW, which has GCC.");
    if (kind != CPPToolSet.Kind.MINGW
        && kind != CPPToolSet.Kind.SYSTEM_UNIX_TOOLSET
        && kind != CPPToolSet.Kind.SYSTEM_WINDOWS_TOOLSET)
      throw new Plan.Refused(
          "Notebooks run on this computer, and “" + name + "” doesn’t. Choose another toolchain"
              + " above the notebook.");
    var environment = new CPPEnvironment(toolchain, project, folder.toFile());
    var path = find(toolchain, cpp);
    if (path == null)
      throw new Plan.Refused(
          "The toolchain “" + name + "” has no compiler for " + (cpp ? "C++" : "C") + ".");
    var about =
        ABOUT.computeIfAbsent(
            path,
            key -> {
              var asked = new Compiler(environment, path, false, "", "");
              try {
                return new String[] {
                  asked.call(List.of("--version"), folder, null).text(),
                  asked.call(List.of("-dumpmachine"), folder, null).text(),
                  asked.call(List.of("-print-file-name=include"), folder, null).text().strip()
                };
              } catch (ExecutionException error) {
                return new String[] {"", "", ""};
              }
            });
    return new Compiler(environment, path, CLANG.matcher(about[0]).find(), about[1], about[2]);
  }

  private static @Nullable String find(CPPToolchains.Toolchain toolchain, boolean cpp) {
    var custom =
        cpp ? toolchain.getCustomCXXCompilerPath() : toolchain.getCustomCCompilerPath();
    if (custom != null && !custom.isBlank()) return custom;
    var names = cpp ? List.of("c++", "g++", "clang++") : List.of("cc", "gcc", "clang");
    var home = toolchain.getToolSetPath();
    if (home != null && !home.isBlank())
      for (var name : names)
        for (var file : List.of(name, name + ".exe")) {
          var inHome = new File(home, "bin/" + file);
          if (inHome.canExecute()) return inHome.getPath();
        }
    var folders =
        PathEnvironmentVariableUtil.getPathDirs(
            Objects.requireNonNullElse(PathEnvironmentVariableUtil.getPathVariableValue(), ""));
    for (var name : names)
      for (var folder : folders) {
        var file = new File(folder, SystemInfo.isWindows ? name + ".exe" : name);
        if (file.isFile() && file.canExecute()) return file.getPath();
      }
    return null;
  }

  /** A command with the variables of the toolchain, such as the folder with its DLLs in PATH. */
  GeneralCommandLine command(String program, List<String> arguments, Path folder)
      throws ExecutionException {
    var command =
        new GeneralCommandLine(program)
            .withParameters(arguments)
            .withWorkingDirectory(folder)
            .withCharset(StandardCharsets.UTF_8);
    environment.prepare(command, CidrToolEnvironment.PrepareFor.BUILD);
    return command;
  }

  Said call(List<String> arguments, Path folder, @Nullable ProgressIndicator indicator)
      throws ExecutionException {
    // Messages in other languages could not be read.
    var command = command(path, arguments, folder).withEnvironment("LC_ALL", "C");
    var handler = new CapturingProcessHandler(command);
    var result =
        indicator == null
            ? handler.runProcess(20_000)
            : handler.runProcessWithProgressIndicator(indicator);
    return new Said(result.getExitCode() != 0, result.getStdout() + result.getStderr());
  }

  boolean isInstalled() {
    return Files.isExecutable(Path.of(path));
  }
}
