package net.clovernotebook.ide;

import com.intellij.ide.plugins.PluginManager;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.components.Service;
import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.extensions.PluginId;
import com.intellij.util.concurrency.AppExecutorUtil;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;

/**
 * Serves the files of Clover Notebook to its editors, and nothing else. Workers and service such as
 * modules need a page with an address. Only this computer reaches it, and only with the random part
 * of the address.
 */
@Service
public final class PageServer implements Disposable {
  private static final Map<String, String> TYPES =
      Map.of(
          "html", "text/html; charset=utf-8",
          "js", "text/javascript; charset=utf-8",
          "css", "text/css; charset=utf-8",
          "json", "application/json",
          "svg", "image/svg+xml",
          "png", "image/png",
          "woff2", "font/woff2",
          "wasm", "application/wasm");

  // Passes messages on. What the page says before the editor listens has to wait.
  private static final String FRAME =
      """
      <!doctype html>
      <html><head><meta charset="utf-8"><style>
      html, body { height: 100%; margin: 0; overflow: hidden }
      iframe { display: block; width: 100%; height: 100%; border: 0 }
      </style></head><body>
      <iframe title="Clover Notebook" src="index.html?host=clion"
        allow="clipboard-read; clipboard-write; autoplay; fullscreen"></iframe>
      <script>
      const frame = document.querySelector("iframe");
      const waiting = [];
      let send = (message) => waiting.push(message);
      function connect(editor) {
        send = editor;
        waiting.splice(0).forEach(send);
      }
      function receive(message) {
        frame.contentWindow.postMessage({ clover: message }, location.origin);
      }
      addEventListener("message", ({ source, data }) => {
        if (source === frame.contentWindow && data?.clover)
          send(JSON.stringify(data.clover));
      });
      addEventListener("focus", () => frame.focus());
      </script></body></html>
      """;

  private final String secret = UUID.randomUUID().toString().replace("-", "");
  private final Path folder;
  private final HttpServer server;
  private final String host;

  public PageServer() throws IOException {
    var id = PluginId.getId("net.clover-notebook");
    var plugin = PluginManager.getInstance().findEnabledPlugin(id);
    folder = plugin.getPluginPath().resolve("page");
    server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0);
    host = "127.0.0.1:" + server.getAddress().getPort();
    server.setExecutor(AppExecutorUtil.getAppExecutorService());
    server.createContext("/" + secret + "/", this::answer);
    server.start();
  }

  public String address() {
    return "http://" + host + "/" + secret + "/editor.html";
  }

  private void answer(HttpExchange exchange) throws IOException {
    try (exchange) {
      var path = exchange.getRequestURI().getPath().substring(secret.length() + 2);
      var file = folder.resolve(path).normalize();
      // Another website could point its own name to this computer.
      var refused =
          !host.equals(exchange.getRequestHeaders().getFirst("Host"))
              || !exchange.getRequestMethod().equals("GET")
              || !file.startsWith(folder);
      if (refused) {
        exchange.sendResponseHeaders(404, -1);
        return;
      }
      var headers = exchange.getResponseHeaders();
      headers.set("X-Content-Type-Options", "nosniff");
      var type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
      headers.set("Content-Type", type == null ? "application/octet-stream" : type);
      // Names of these files have a hash of their contents.
      headers.set(
          "Cache-Control",
          path.startsWith("assets/") ? "max-age=31536000, immutable" : "no-cache");
      if (path.equals("editor.html")) {
        var bytes = FRAME.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(200, bytes.length);
        exchange.getResponseBody().write(bytes);
      } else if (Files.isRegularFile(file)) {
        exchange.sendResponseHeaders(200, Files.size(file));
        Files.copy(file, exchange.getResponseBody());
      } else exchange.sendResponseHeaders(404, -1);
    } catch (IOException error) {
      // The page went away while it was loading.
      Logger.getInstance(PageServer.class).debug(error);
    }
  }

  @Override
  public void dispose() {
    server.stop(0);
  }
}
