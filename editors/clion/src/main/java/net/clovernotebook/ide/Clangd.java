package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.PathManager;
import com.intellij.openapi.components.Service;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.io.FileUtil;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import org.jetbrains.annotations.Nullable;

/**
 * Asks the clangd that comes with CLion about notebooks. It is a program of its own, because the one
 * that CLion runs only knows the files of the project.
 */
@Service(Service.Level.PROJECT)
public final class Clangd implements Disposable {
  private static final Logger LOG = Logger.getInstance(Clangd.class);

  /** A program that clangd has open, as it saw it last. */
  private static final class Open {
    String uri;
    String text;
    List<String> command;
    int version;
    // Before it has read the headers once, clangd suggests next to nothing.
    CompletableFuture<JsonElement> ready;
  }

  private final Map<String, Open> files = new HashMap<>();
  private final Map<Integer, CompletableFuture<JsonElement>> waiting = new ConcurrentHashMap<>();
  private Process process;
  private Path folder;
  private String driver;
  private int asked;
  // One that ends at once should not be started for every key.
  private int starts;

  static Clangd of(Project project) {
    return project.getService(Clangd.class);
  }

  private static @Nullable Path find() {
    var all = Path.of(PathManager.getBinPath(), "clang");
    if (!Files.isDirectory(all)) return null;
    try (var files = Files.find(all, 4, (file, about) -> about.isRegularFile())) {
      return files
          .filter(file -> file.getFileName().toString().matches("clangd(\\.exe)?"))
          .findFirst()
          .orElse(null);
    } catch (IOException error) {
      return null;
    }
  }

  /**
   * Asks about a place in a program. `key` is the notebook. The answer is null if there is no
   * clangd.
   */
  synchronized CompletableFuture<JsonElement> ask(
      String method,
      String key,
      String source,
      boolean cpp,
      List<String> command,
      Draft.Place place) {
    try {
      // clangd only asks compilers for their headers that it was allowed to at its start.
      if (process == null || !process.isAlive() || !command.getFirst().equals(driver))
        if (!start(command.getFirst())) return CompletableFuture.completedFuture(null);
      show(key, source, cpp, command);
      var parameters = new JsonObject();
      var document = new JsonObject();
      document.addProperty("uri", files.get(key).uri);
      parameters.add("textDocument", document);
      var position = new JsonObject();
      position.addProperty("line", place.line());
      position.addProperty("character", place.column());
      parameters.add("position", position);
      var open = files.get(key);
      if (open.ready == null) open.ready = request("textDocument/hover", parameters);
      return open.ready.isDone()
          ? request(method, parameters)
          : open.ready.thenComposeAsync(ready -> later(method, parameters));
    } catch (IOException error) {
      LOG.info(error);
      stop();
      return CompletableFuture.completedFuture(null);
    }
  }

  private synchronized CompletableFuture<JsonElement> later(String method, JsonObject parameters) {
    try {
      if (process != null) return request(method, parameters);
    } catch (IOException error) {
      LOG.info(error);
    }
    return CompletableFuture.completedFuture(null);
  }

  private boolean start(String compiler) throws IOException {
    if (starts >= 10) return false;
    var path = find();
    if (path == null) return false;
    stop();
    starts++;
    folder = Files.createTempDirectory("clover-clangd");
    driver = compiler;
    process =
        new ProcessBuilder(
                path.toString(),
                "--query-driver=" + compiler,
                "--background-index=false",
                "--clang-tidy=false",
                "--function-arg-placeholders=0",
                "--header-insertion=iwyu",
                "--limit-results=200",
                "--pch-storage=memory",
                "--log=error")
            .directory(folder.toFile())
            // Its messages are for the people who make it.
            .redirectError(ProcessBuilder.Redirect.DISCARD)
            .start();
    var output = new BufferedInputStream(process.getInputStream());
    var reader = new Thread(() -> read(output), "Clover Notebook clangd");
    reader.setDaemon(true);
    reader.start();
    var parameters =
        JsonParser.parseString(
                """
                {"processId": null, "rootUri": null, "capabilities": {"textDocument": {
                  "completion": {"completionItem": {"snippetSupport": false}},
                  "hover": {"contentFormat": ["markdown"]}}}}""")
            .getAsJsonObject();
    request("initialize", parameters);
    send("initialized", new JsonObject(), null);
    return true;
  }

  private void show(String key, String source, boolean cpp, List<String> command)
      throws IOException {
    var open = files.get(key);
    if (open == null) {
      open = new Open();
      var file = folder.resolve("notebook-" + files.size() + (cpp ? ".cpp" : ".c"));
      open.uri = file.toUri().toString();
      files.put(key, open);
    }
    if (!command.equals(open.command)) {
      var file = Path.of(java.net.URI.create(open.uri)).toString();
      var arguments = new JsonArray();
      command.forEach(arguments::add);
      arguments.add(file);
      var one = new JsonObject();
      one.addProperty("workingDirectory", folder.toString());
      one.add("compilationCommand", arguments);
      var changes = new JsonObject();
      changes.add(file, one);
      var settings = new JsonObject();
      settings.add("compilationDatabaseChanges", changes);
      var parameters = new JsonObject();
      parameters.add("settings", settings);
      send("workspace/didChangeConfiguration", parameters, null);
      open.command = List.copyOf(command);
    }
    if (source.equals(open.text)) return;
    var isNew = open.text == null;
    open.text = source;
    var document = new JsonObject();
    document.addProperty("uri", open.uri);
    document.addProperty("version", ++open.version);
    var parameters = new JsonObject();
    parameters.add("textDocument", document);
    if (isNew) {
      document.addProperty("languageId", cpp ? "cpp" : "c");
      document.addProperty("text", source);
      send("textDocument/didOpen", parameters, null);
    } else {
      var change = new JsonObject();
      change.addProperty("text", source);
      var changes = new JsonArray();
      changes.add(change);
      parameters.add("contentChanges", changes);
      send("textDocument/didChange", parameters, null);
    }
  }

  private CompletableFuture<JsonElement> request(String method, JsonObject parameters)
      throws IOException {
    var id = ++asked;
    var answer = new CompletableFuture<JsonElement>();
    waiting.put(id, answer);
    send(method, parameters, id);
    return answer;
  }

  private void send(String method, JsonObject parameters, Integer id) throws IOException {
    var message = new JsonObject();
    message.addProperty("jsonrpc", "2.0");
    if (id != null) message.addProperty("id", id);
    message.addProperty("method", method);
    message.add("params", parameters);
    var bytes = message.toString().getBytes(StandardCharsets.UTF_8);
    var out = process.getOutputStream();
    out.write(("Content-Length: " + bytes.length + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
    out.write(bytes);
    out.flush();
  }

  private void read(InputStream input) {
    try (input) {
      while (true) {
        var length = 0;
        for (var line = line(input); !line.isEmpty(); line = line(input))
          if (line.startsWith("Content-Length:")) length = Integer.parseInt(line.substring(15).trim());
        var message =
            JsonParser.parseString(
                    new String(input.readNBytes(length), StandardCharsets.UTF_8))
                .getAsJsonObject();
        if (!message.has("id") || message.has("method")) continue;
        var answer = waiting.remove(message.get("id").getAsInt());
        var result = message.get("result");
        if (answer != null) answer.complete(result instanceof JsonNull ? null : result);
      }
    } catch (IOException | RuntimeException ended) {
      LOG.debug(ended);
      for (var id : List.copyOf(waiting.keySet())) {
        var answer = waiting.remove(id);
        if (answer != null) answer.complete(null);
      }
    }
  }

  private static String line(InputStream input) throws IOException {
    var line = new StringBuilder();
    for (var next = input.read(); next != '\n'; next = input.read()) {
      if (next < 0) throw new IOException("clangd ended.");
      if (next != '\r') line.append((char) next);
    }
    return line.toString();
  }

  synchronized void close(String key) {
    var open = files.remove(key);
    if (open == null || open.text == null || process == null || !process.isAlive()) return;
    var document = new JsonObject();
    document.addProperty("uri", open.uri);
    var parameters = new JsonObject();
    parameters.add("textDocument", document);
    try {
      send("textDocument/didClose", parameters, null);
    } catch (IOException error) {
      stop();
    }
  }

  private synchronized void stop() {
    if (process != null) process.destroyForcibly();
    process = null;
    files.clear();
    if (folder != null) FileUtil.delete(folder.toFile());
    folder = null;
  }

  @Override
  public void dispose() {
    stop();
  }
}
