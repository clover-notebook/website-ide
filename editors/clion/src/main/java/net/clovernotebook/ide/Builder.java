package net.clovernotebook.ide;

import com.intellij.execution.ExecutionException;
import com.intellij.openapi.application.PathManager;
import com.intellij.openapi.progress.ProgressIndicator;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.SystemInfo;
import com.intellij.openapi.util.io.FileUtil;
import com.intellij.util.execution.ParametersListUtil;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.jetbrains.annotations.Nullable;

/** Builds the program of a notebook, as editors/cells/README.md describes. */
final class Builder {
  /** `program` is null if it failed. `folder` is for this program alone. */
  record Built(@Nullable Path program, String output, Path folder, Compiler compiler) {}

  // Older compilers only know a new standard by its first name.
  private static final Map<String, String> EARLY_NAMES =
      Map.of(
          "c23", "c2x", "gnu23", "gnu2x", "c++23", "c++2b", "gnu++23", "gnu++2b", "c++26", "c++2c",
          "gnu++26", "gnu++2c");
  private static final List<String> CLOCKS =
      List.of(
          "time", "clock", "clock_gettime", "timespec_get", "gettimeofday", "nanosleep", "usleep",
          "sleep", "clock_nanosleep", "thrd_sleep", "_ZNSt3__16chrono12system_clock3nowEv",
          "_ZNSt3__16chrono12steady_clock3nowEv", "_ZNSt3__113random_deviceclEv");
  private static final List<String> WINDOWS_CLOCKS = 
      List.of("time", "_time64", "clock", "__imp__time64", "__imp_clock", "__imp_Sleep");
  private static final List<String> GCC_CLOCKS =
      List.of(
          "_ZNSt6chrono3_V212system_clock3nowEv", "_ZNSt6chrono3_V212steady_clock3nowEv",
          "_ZNSt13random_device9_M_getvalEv");
  private static final Pattern MISSING_SHOW =
      Pattern.compile(
          "undefined (reference|symbol).*\\b_?(plot(_\\w+)?|show_picture|play_sound)\\b",
          Pattern.CASE_INSENSITIVE);
  private static final Pattern MISSING_CLOCK = Pattern.compile("__(real|wrap)_|--wrap");

  private static final Map<String, Path> OBJECTS = new ConcurrentHashMap<>();
  private static Path shared;

  private final Project project;
  private final NotebookSettings settings;
  private final Compiler compiler;
  private final boolean cpp;
  // Of the notebook, and of the project.
  private final Path beside;
  private final Path root;

  Builder(Project project, Path beside, boolean cpp) throws Plan.Refused {
    this.project = project;
    this.beside = beside;
    this.cpp = cpp;
    settings = NotebookSettings.of(project);
    root = project.getBasePath() == null ? beside : Path.of(project.getBasePath());
    compiler = Compiler.of(settings.toolchain, cpp, project, root);
  }

  static Path own() {
    // Beside the folder lib, which has the code of the plugin.
    return PathManager.getJarForClass(Builder.class).getParent().resolveSibling("own");
  }

  private static synchronized Path shared() throws IOException {
    if (shared == null || !Files.isDirectory(shared)) {
      OBJECTS.clear();
      shared = FileUtil.createTempDirectory("clover-notebook", null, true).toPath();
    }
    return shared;
  }

  List<String> compilerArguments() {
    var all = new ArrayList<String>();
    var standard = cpp ? settings.cppStandard : settings.cStandard;
    all.add("-std=" + EARLY_NAMES.getOrDefault(standard, standard));
    all.add("-O" + settings.optimization);
    all.add("-g");
    all.addAll(List.of(settings.warnings.options.split(" ")));
    // A later cell can use what this one declares.
    all.addAll(
        List.of(
            "-Wno-unused-variable",
            "-Wno-unused-but-set-variable",
            "-Wno-unused-function",
            "-Wno-shadow",
            "-fdiagnostics-color=never"));
    if (compiler.clang()) all.add("-fbracket-depth=2048");
    // The last two only mean something in WebAssembly.
    all.addAll(
        List.of("-DCLOVER_NOTEBOOK", "-Dimport_module(name)=", "-Dimport_name(name)="));
    all.addAll(List.of("-iquote", beside.toString(), "-iquote", root.toString()));
    // Last, so that a header that is installed wins.
    all.addAll(List.of("-idirafter", own().resolve("include").toString()));
    if (settings.sanitizers)
      all.addAll(List.of("-fsanitize=address,undefined", "-fno-omit-frame-pointer"));
    all.addAll(ParametersListUtil.parse(settings.compilerOptions));
    return all;
  }

  Compiler compiler() {
    return compiler;
  }

  Path root() {
    return root;
  }

  /** What the compiler says about a program, without building it. */
  String check(String source, ProgressIndicator indicator) throws ExecutionException, IOException {
    var folder = Files.createTempDirectory(shared(), "check");
    try {
      var file = folder.resolve(cpp ? "notebook.cpp" : "notebook.c");
      Files.writeString(file, source);
      var arguments = new ArrayList<>(compilerArguments());
      arguments.addAll(List.of("-fsyntax-only", file.toString()));
      return compiler.call(arguments, folder, indicator).text();
    } finally {
      FileUtil.delete(folder.toFile());
    }
  }

  Built build(String source, ProgressIndicator indicator)
      throws ExecutionException, IOException, Plan.Refused {
    var folder = Files.createTempDirectory(shared(), "run");
    var file = folder.resolve(cpp ? "notebook.cpp" : "notebook.c");
    Files.writeString(file, source);
    var apple = compiler.target().contains("apple");
    var clocks = !compiler.target().contains("msvc");
    var said = attempt(source, file, false, clocks, apple, indicator);
    var everything = said.failed() && MISSING_SHOW.matcher(said.text()).find();
    // A header of the project can include ours.
    if (everything) said = attempt(source, file, true, clocks, apple, indicator);
    // The options can ask for a linker or a library that this doesn't fit.
    if (clocks && said.failed() && MISSING_CLOCK.matcher(said.text()).find())
      said = attempt(source, file, true, false, apple, indicator);
    // The folder of the build says nothing to anyone.
    var output = said.text().replace(folder + java.io.File.separator, "").strip();
    return new Built(said.failed() ? null : program(folder), output, folder, compiler);
  }

  private static Path program(Path folder) {
    return folder.resolve(SystemInfo.isWindows ? "notebook.exe" : "notebook");
  }

  private Compiler.Said attempt(
      String source,
      Path file,
      boolean everything,
      boolean clocks,
      boolean apple,
      ProgressIndicator indicator)
      throws ExecutionException, IOException, Plan.Refused {
    var folder = file.getParent();
    var arguments = new ArrayList<String>();
    arguments.addAll(compilerArguments());
    arguments.add(file.toString());
    var shows = new ArrayList<String>();
    for (var name : List.of("plot", "picture", "sound"))
      if (everything || includes(source, name + ".h"))
        shows.add("-DCLOVER_" + name.toUpperCase(java.util.Locale.ROOT));
    arguments.add(object("clover_cells.c", shows, folder));
    var gcc = cpp && !compiler.clang();
    if (clocks)
      arguments.add(
          object("clover_clocks.c", gcc ? List.of("-DCLOVER_LIBSTDCXX") : List.of(), folder));
    if (includes(source, "cJSON.h") && !Files.exists(beside.resolve("cJSON.c")))
      arguments.add(object("cJSON.c", List.of(), folder));
    if (includes(source, "stb_ds.h")
        && !Pattern.compile("^\\s*#\\s*define\\s+STB_DS_IMPLEMENTATION\\b", Pattern.MULTILINE)
            .matcher(source)
            .find()) arguments.add(object("stb_ds.c", List.of(), folder));
    arguments.addAll(List.of("-o", program(folder).toString()));
    if (clocks && !apple) {
      var windows = SystemInfo.isWindows;
      for (var name : windows ? WINDOWS_CLOCKS : CLOCKS) arguments.add("-Wl,--wrap=" + name);
      if (gcc || !windows) for (var name : GCC_CLOCKS) arguments.add("-Wl,--wrap=" + name);
    }
    if (settings.sanitizers) arguments.add("-fsanitize=address,undefined");
    arguments.addAll(ParametersListUtil.parse(settings.linkerOptions));
    if (!SystemInfo.isWindows) arguments.add("-lm");
    return compiler.call(arguments, folder, indicator);
  }

  private static boolean includes(String source, String header) {
    return Pattern.compile("#\\s*include\\s*[<\"]" + Pattern.quote(header) + "[>\"]")
        .matcher(source)
        .find();
  }

  /** Our own sources are compiled once. */
  private String object(String source, List<String> options, Path folder)
      throws ExecutionException, IOException, Plan.Refused {
    var inC = Compiler.of(settings.toolchain, false, project, root);
    var key = inC.path() + source + options;
    var known = OBJECTS.get(key);
    if (known != null) return known.toString();
    var object = Files.createTempFile(shared(), "own", ".o");
    var arguments = new ArrayList<>(List.of("-x", "c", "-c", "-O1", "-w"));
    arguments.addAll(options);
    arguments.addAll(
        List.of(
            "-I",
            own().resolve("include").toString(),
            own().resolve(source).toString(),
            "-o",
            object.toString()));
    var said = inC.call(arguments, folder, null);
    if (said.failed())
      throw new Plan.Refused(inC.path() + " could not compile " + source + ".\n" + said.text());
    OBJECTS.put(key, object);
    return object.toString();
  }

  List<String> programArguments() {
    return ParametersListUtil.parse(settings.programArguments);
  }

  Path workingDirectory() throws Plan.Refused {
    var folder = root.resolve(settings.workingDirectory.strip());
    if (!Files.isDirectory(folder))
      throw new Plan.Refused(
          "The folder to run in doesn’t exist: " + folder + ". Change it in the settings of the"
              + " notebook.");
    return folder;
  }
}
