package net.clovernotebook.ide;

import com.google.gson.JsonObject;
import com.intellij.execution.ExecutionException;
import com.intellij.execution.process.OSProcessUtil;
import com.intellij.openapi.util.SystemInfo;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import net.clovernotebook.ide.Messages.Message;

/** Runs the program of a notebook and says what the new cells do. Every call is on one thread. */
final class ProgramRun {
  interface Listener {
    /** The step with this number starts. */
    void cell(int step);

    void text(String text, boolean error);

    /** The charts of the cell, in the form of the file. */
    void charts(JsonObject charts);

    void picture(Media.Picture picture);

    void sound(Media.Sound sound);

    /** The program waits for a line. Answer with `answer`. */
    void asks();
  }

  /** `problem` is null if it came to its end by itself. */
  record Ended(String problem, int code, boolean complete, Told told) {}

  private static final int MOST_OUTPUT = 512 * 1024;
  private static final int MOST_WAITING = 8 << 20;
  private static final Pattern READS =
      Pattern.compile(
          "\\b(scanf|vscanf|fscanf|getchar|getc|fgetc|gets|fgets|getline|getdelim|fread|read|cin"
              + "|wcin|stdin|scanf_s|gets_s|_getch|getch)\\b");
  private static final Pattern READING = Pattern.compile("^(0|63) 0x0 .*", Pattern.DOTALL);
  private static final Map<Integer, String> SIGNALS =
      Map.of(
          11, "The program used memory that isn’t its own (segmentation fault).",
          7, "The program used memory that isn’t its own (bus error).",
          10, "The program used memory that isn’t its own (bus error).",
          8, "The program divided by zero, or did another impossible calculation.",
          6, "The program stopped itself (abort).",
          4, "The program reached code that it can’t run.");
  private static final Map<Integer, String> WINDOWS_CRASHES =
      Map.of(
          0xc0000005, SIGNALS.get(11),
          0xc0000094, SIGNALS.get(8),
          0xc00000fd, "The program used up its stack, often through endless recursion.",
          0xc0000135, "A DLL that the program needs is missing.");

  /** One of the two streams of the program. Errors only have the marks of cells. */
  private static final class Stream {
    final boolean error;
    final ArrayDeque<Object> items = new ArrayDeque<>();
    boolean ended;

    Stream(boolean error) {
      this.error = error;
    }
  }

  private final Listener listener;
  // How many steps there are, and how many of them ran before.
  private final int count;
  private final int earlier;
  private final boolean livesOn;
  private final Charts charts = new Charts();
  private final Media media = new Media();
  private final List<Stream> streams = List.of(new Stream(false), new Stream(true));
  private final List<String> lines = new ArrayList<>();
  private boolean inputEnded;
  private int step = -1;
  private int shown;
  private long waiting;
  private String failure;
  private Process process;
  private OutputStream input;
  private boolean asking;
  private volatile boolean stopped;
  private volatile long lastSign = System.nanoTime();

  ProgramRun(Listener listener, int count, int earlier, boolean livesOn) {
    this.listener = listener;
    this.count = count;
    this.earlier = earlier;
    this.livesOn = livesOn;
  }

  /** Returns once the program ended. */
  Ended run(Builder builder, Builder.Built built, String source, Told told)
      throws ExecutionException, IOException, Plan.Refused, InterruptedException {
    var token = UUID.randomUUID().toString().replace("-", "");
    var times = built.folder().resolve("times");
    var newTimes = built.folder().resolve("new-times");
    Files.write(times, told.times());
    var command =
        built
            .compiler()
            .command(
                built.program().toString(), builder.programArguments(), builder.workingDirectory())
            .withEnvironment("CLOVER_CELLS", token)
            .withEnvironment("CLOVER_EARLIER", Integer.toString(earlier))
            .withEnvironment("CLOVER_TIMES", times.toString())
            .withEnvironment("CLOVER_NEW_TIMES", newTimes.toString());
    synchronized (this) {
      if (stopped) return new Ended("Stopped.", 0, false, Told.NOTHING);
      process = command.createProcess();
      input = process.getOutputStream();
    }
    var readers =
        List.of(
            listen(process.getInputStream(), streams.get(0), token),
            listen(process.getErrorStream(), streams.get(1), token));
    // Lines that it got earlier come first, so that it reads the same again.
    for (var line : told.lines()) write(line);
    var reads = READS.matcher(source).find();
    // Without this, a program that reads although nothing suggests it would wait forever.
    if (!reads || told.inputEnded()) write(null);
    while (!process.waitFor(60, java.util.concurrent.TimeUnit.MILLISECONDS))
      if (reads) askIfItWaits();
    for (var reader : readers) reader.join(5000);
    synchronized (this) {
      if (isNew(step) && failure == null) guarded(this::finishCell);
      var code = process.exitValue();
      var problem = failure != null ? failure : stopped ? "Stopped." : crash(code);
      var bytes = Files.exists(newTimes) ? Files.readAllBytes(newTimes) : new byte[0];
      return new Ended(
          problem,
          code,
          problem == null && step == count,
          new Told(List.copyOf(lines), inputEnded, bytes));
    }
  }

  private static String crash(int code) {
    if (SystemInfo.isWindows) return WINDOWS_CRASHES.get(code);
    return code > 128 ? SIGNALS.get(code - 128) : null;
  }

  void stop() {
    synchronized (this) {
      stopped = true;
      if (process == null) return;
    }
    OSProcessUtil.killProcessTree(process);
  }

  /** A line that the user typed, or null at the end of the input. */
  synchronized void answer(String line) {
    if (!asking) return;
    asking = false;
    if (line == null) inputEnded = true;
    else lines.add(line);
    lastSign = System.nanoTime();
    write(line);
  }

  // A program can end without reading them.
  private synchronized void write(String line) {
    if (input == null) return;
    try {
      if (line == null) {
        input.close();
        input = null;
      } else {
        input.write((line + "\n").getBytes(StandardCharsets.UTF_8));
        input.flush();
      }
    } catch (IOException error) {
      input = null;
    }
  }

  private void askIfItWaits() {
    synchronized (this) {
      if (asking || input == null || !isNew(step)) return;
    }
    var silence = (System.nanoTime() - lastSign) / 1_000_000;
    var waits = waits(process.pid());
    // Elsewhere than on Linux, silence for a moment is the only sign.
    if (waits == null ? silence < 400 : !waits || silence < 40) return;
    synchronized (this) {
      asking = true;
    }
    listener.asks();
  }

  private static Boolean waits(long process) {
    if (!SystemInfo.isLinux) return null;
    try {
      // read is 0 on x86-64 and 63 on Arm. Its first argument is the input.
      return READING
          .matcher(Files.readString(Path.of("/proc/" + process + "/syscall")))
          .matches();
    } catch (IOException error) {
      return null;
    }
  }

  private Thread listen(InputStream source, Stream stream, String token) {
    var messages =
        new Messages(
            token,
            text -> {
              waiting += text.length();
              stream.items.add(text);
            },
            message -> {
              if (!stream.error || message.name().equals("cell")) stream.items.add(message);
            });
    return Thread.ofVirtual()
        .name("Notebook output")
        .start(
            () -> {
              try (var reader = new InputStreamReader(source, StandardCharsets.UTF_8)) {
                var buffer = new char[16 * 1024];
                for (int size; (size = reader.read(buffer)) >= 0; ) {
                  lastSign = System.nanoTime();
                  var text = new String(buffer, 0, size);
                  synchronized (this) {
                    if (failure == null)
                      guarded(
                          () -> {
                            messages.read(text);
                            drain();
                          });
                  }
                }
              } catch (IOException error) {
                // The program was stopped.
              }
              synchronized (this) {
                stream.ended = true;
                if (failure == null)
                  guarded(
                      () -> {
                        messages.end();
                        drain();
                      });
              }
            });
  }

  private void guarded(Runnable work) {
    try {
      work.run();
    } catch (Charts.Refused error) {
      fail(error.getMessage());
    } catch (RuntimeException error) {
      fail("The program sent something that is no chart, picture or sound.");
    }
  }

  private void fail(String message) {
    if (failure == null) failure = message;
    OSProcessUtil.killProcessTree(process);
  }

  private boolean isNew(int index) {
    return index >= earlier && (index < count || !livesOn);
  }

  private static boolean isMark(Object item) {
    return item instanceof Message message && message.name().equals("cell");
  }

  /**
   * Both streams have a mark for each cell. What one of them brings after a mark waits until the
   * other one got there too, or an error would show below the cell that follows it.
   */
  private void drain() {
    while (true) {
      for (var stream : streams)
        while (!stream.items.isEmpty() && !isMark(stream.items.peek())) {
          var item = stream.items.remove();
          if (item instanceof String text) {
            waiting -= text.length();
            show(text, stream.error);
          } else receive((Message) item);
        }
      var next = Integer.MAX_VALUE;
      for (var stream : streams) {
        // A program can close one of them, or send it elsewhere.
        if (stream.items.isEmpty()) {
          if (!stream.ended && waiting < MOST_WAITING) return;
        } else next = Math.min(next, mark(stream));
      }
      if (next == Integer.MAX_VALUE) return;
      for (var stream : streams)
        if (!stream.items.isEmpty() && mark(stream) == next) stream.items.remove();
      if (isNew(step)) finishCell();
      step = next;
      if (step >= earlier && step < count) listener.cell(step);
    }
  }

  private static int mark(Stream stream) {
    return (int) ((Message) stream.items.peek()).number(0);
  }

  private void finishCell() {
    var drawn = new JsonObject();
    if (charts.moveTo(drawn)) listener.charts(drawn);
    media.nextCell();
  }

  private void show(String text, boolean error) {
    if (!isNew(step)) return;
    text = text.replace("\r\n", "\n");
    var room = MOST_OUTPUT - shown;
    shown += text.length();
    if (room > 0) listener.text(text.substring(0, Math.min(room, text.length())), error);
    if (shown > MOST_OUTPUT)
      throw new Charts.Refused(
          "Output stopped at 512 KiB. Check the program for an endless loop.");
  }

  private void receive(Message message) {
    if (!isNew(step)) return;
    var name = message.name();
    switch (name) {
      case "point" -> charts.point(series(message), message.number(1), message.number(2));
      case "chart" -> charts.start(message.text(0), message.text(1), message.text(2));
      case "bar" -> {
        var label = message.text(1);
        charts.bar(series(message), label == null ? "" : label, message.number(2));
      }
      case "sample" -> charts.sample(series(message), message.number(1));
      case "bins" -> charts.bins(message.number(0));
      case "heatmap" -> {
        var rows = message.number(1);
        var columns = message.number(2);
        if (rows < 1 || columns < 1 || rows * columns > Charts.MOST_CELLS)
          throw new Charts.Refused(
              "plot_heatmap needs at least one row and column, and up to 65,536 values.");
        var all = new double[(int) (rows * columns)];
        var bytes = message.bytes(3).asDoubleBuffer();
        if (bytes.remaining() < all.length)
          throw new Charts.Refused("plot_heatmap needs a pointer to its double values.");
        bytes.get(all);
        var title = message.text(0);
        charts.heatmap(title == null || title.isEmpty() ? "Heatmap" : title, all, (int) columns);
      }
      case "picture" ->
          listener.picture(
              media.picture(
                  message.text(0),
                  message.bytes(4),
                  (int) message.number(1),
                  (int) message.number(2),
                  (int) message.number(3)));
      case "sound" ->
          listener.sound(
              media.sound(
                  message.text(0),
                  floats(message.bytes(4)),
                  (int) message.number(1),
                  (int) message.number(2),
                  (int) message.number(3)));
      default -> {}
    }
  }

  private static float[] floats(ByteBuffer bytes) {
    var all = new float[bytes.remaining() / 4];
    bytes.order(ByteOrder.nativeOrder()).asFloatBuffer().get(all);
    return all;
  }

  private static String series(Message message) {
    var name = message.text(0);
    return name == null || name.isEmpty() ? "Series" : name;
  }
}
