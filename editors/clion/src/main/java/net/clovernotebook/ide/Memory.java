package net.clovernotebook.ide;

import com.google.gson.JsonElement;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import com.intellij.openapi.application.PathManager;
import com.intellij.openapi.components.Service;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/** Keeps the settings of the notebook and the libraries that the user added, for every project. */
@Service
public final class Memory {
  private final Path folder = PathManager.getConfigDir().resolve("clover-notebook");

  /** Null if nothing was kept yet. */
  public synchronized JsonElement read(String name) {
    try {
      return JsonParser.parseString(Files.readString(folder.resolve(name + ".json")));
    } catch (IOException | JsonParseException error) {
      return null;
    }
  }

  public synchronized void keep(String name, JsonElement value) throws IOException {
    Files.createDirectories(folder);
    // A crash in the middle must not lose the last ones.
    var next = folder.resolve(name + ".json.new");
    Files.writeString(next, value.toString());
    Files.move(next, folder.resolve(name + ".json"), StandardCopyOption.REPLACE_EXISTING);
  }
}
