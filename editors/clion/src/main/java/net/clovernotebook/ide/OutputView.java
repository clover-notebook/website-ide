package net.clovernotebook.ide;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.intellij.execution.ui.ConsoleViewContentType;
import com.intellij.icons.AllIcons;
import com.intellij.openapi.editor.colors.EditorColorsManager;
import com.intellij.openapi.editor.colors.EditorFontType;
import com.intellij.openapi.ui.VerticalFlowLayout;
import com.intellij.ui.components.JBLabel;
import com.intellij.ui.components.JBTextField;
import com.intellij.ui.scale.JBUIScale;
import com.intellij.util.ui.JBUI;
import com.intellij.util.ui.UIUtil;
import java.awt.BorderLayout;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.event.KeyAdapter;
import java.awt.event.KeyEvent;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.Locale;
import java.util.function.Consumer;
import javax.imageio.ImageIO;
import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.Clip;
import javax.sound.sampled.LineEvent;
import javax.sound.sampled.LineUnavailableException;
import javax.swing.Icon;
import javax.swing.JButton;
import javax.swing.JComponent;
import javax.swing.JPanel;
import javax.swing.JTextPane;
import javax.swing.text.BadLocationException;
import javax.swing.text.SimpleAttributeSet;
import javax.swing.text.StyleConstants;

/** What a cell shows below its code. `saved` is the same in the form of the file, or null. */
final class OutputView extends JPanel {
  private JsonObject saved;
  // The one that more text goes to.
  private JTextPane open;
  private JComponent question;
  private Clip playing;

  OutputView() {
    super(new VerticalFlowLayout(VerticalFlowLayout.TOP, 0, JBUI.scale(4), true, false));
    setOpaque(false);
    setBorder(JBUI.Borders.empty(2, 8, 4, 0));
    setVisible(false);
  }

  JsonObject saved() {
    return saved;
  }

  void clear() {
    if (playing != null) playing.close();
    playing = null;
    saved = null;
    open = null;
    question = null;
    removeAll();
    setVisible(false);
    refresh();
  }

  /** Shows what the file has. */
  void show(JsonObject output) {
    clear();
    if (output == null) return;
    var error = output.has("error") && output.get("error").getAsBoolean();
    if (output.has("text")) write(output.get("text").getAsString(), error);
    addCharts(output);
    if (output.get("pictures") instanceof JsonArray pictures)
      for (var item : pictures) {
        var picture = item.getAsJsonObject();
        addPicture(
            picture.get("title").getAsString(),
            Base64.getDecoder().decode(picture.get("png").getAsString()));
      }
    saved = output;
  }

  private JsonObject output() {
    if (saved == null) {
      saved = new JsonObject();
      saved.addProperty("text", "");
      saved.add("series", new JsonArray());
    }
    return saved;
  }

  void text(String text, boolean error) {
    output().addProperty("text", saved.get("text").getAsString() + text);
    if (error) saved.addProperty("error", true);
    write(text, error);
  }

  /** A message of ours, which no file gets. */
  void note(String text) {
    var needsLine = open != null && !open.getText().isEmpty() && !open.getText().endsWith("\n");
    write((needsLine ? "\n" : "") + text, true);
  }

  private void write(String text, boolean error) {
    if (text.isEmpty()) return;
    if (open == null) {
      open = new Text();
      add(open);
    }
    var type =
        error ? ConsoleViewContentType.ERROR_OUTPUT : ConsoleViewContentType.NORMAL_OUTPUT;
    var style = new SimpleAttributeSet();
    var color = type.getAttributes().getForegroundColor();
    StyleConstants.setForeground(
        style, color == null ? EditorColorsManager.getInstance().getGlobalScheme().getDefaultForeground() : color);
    var document = open.getStyledDocument();
    try {
      document.insertString(document.getLength(), text, style);
    } catch (BadLocationException error1) {
      throw new IllegalStateException(error1);
    }
    refresh();
  }

  void charts(JsonObject drawn) {
    for (var name : new String[] {"series", "charts"}) {
      if (!(drawn.get(name) instanceof JsonArray more)) continue;
      if (output().get(name) instanceof JsonArray list) list.addAll(more);
      else saved.add(name, more);
    }
    addCharts(drawn);
  }

  private void addCharts(JsonObject output) {
    for (var chart : ChartView.of(output)) {
      put(chart);
      var names = chart.legend();
      if (names.isEmpty()) continue;
      var legend = new JPanel(new FlowLayout(FlowLayout.LEFT, JBUI.scale(12), 0));
      legend.setOpaque(false);
      legend.setBorder(JBUI.Borders.emptyLeft(32));
      for (var name : names) {
        var dot = JBUIScale.scaleIcon(new com.intellij.util.ui.ColorIcon(8, name.color()));
        legend.add(new JBLabel(name.text(), dot, JBLabel.LEFT));
      }
      add(legend);
    }
  }

  void picture(Media.Picture picture) {
    var item = new JsonObject();
    item.addProperty("title", picture.title());
    item.addProperty("width", picture.width());
    item.addProperty("height", picture.height());
    item.addProperty("png", Base64.getEncoder().encodeToString(picture.png()));
    if (!output().has("pictures")) saved.add("pictures", new JsonArray());
    saved.getAsJsonArray("pictures").add(item);
    addPicture(picture.title(), picture.png());
  }

  private void addPicture(String title, byte[] png) {
    try {
      var image = ImageIO.read(new ByteArrayInputStream(png));
      if (image == null) return;
      put(new Picture(image));
      if (!title.isEmpty()) add(new JBLabel(title, UIUtil.ComponentStyle.SMALL));
    } catch (IOException error) {
      note("A picture in this file can’t be read.");
    }
  }

  void sound(Media.Sound sound) {
    var row = new JPanel(new FlowLayout(FlowLayout.LEFT, JBUI.scale(6), 0));
    row.setOpaque(false);
    var play = new JButton("Play", AllIcons.Actions.Execute);
    play.addActionListener(event -> play(sound, play));
    row.add(play);
    var length = String.format(Locale.ROOT, "%.1f s", sound.seconds());
    row.add(new JBLabel(sound.title().isEmpty() ? length : sound.title() + ", " + length));
    put(row);
  }

  private void play(Media.Sound sound, JButton button) {
    if (playing != null) {
      var same = playing.isRunning() && button.getText().equals("Stop");
      playing.close();
      playing = null;
      if (same) return;
    }
    try {
      var clip = AudioSystem.getClip();
      var format = new AudioFormat(sound.rate(), 16, sound.channels(), true, false);
      clip.open(format, sound.samples(), 0, sound.samples().length);
      clip.addLineListener(
          event -> {
            if (event.getType() == LineEvent.Type.STOP || event.getType() == LineEvent.Type.CLOSE)
              UIUtil.invokeLaterIfNeeded(() -> label(button, "Play", AllIcons.Actions.Execute));
          });
      clip.start();
      playing = clip;
      label(button, "Stop", AllIcons.Actions.Suspend);
    } catch (LineUnavailableException | IllegalArgumentException error) {
      note("This computer can’t play the sound: " + error.getMessage());
    }
  }

  private static void label(JButton button, String text, Icon icon) {
    button.setText(text);
    button.setIcon(icon);
  }

  /** Lets the user type a line. The answer is null for the end of the input. */
  void ask(Consumer<String> answer) {
    var field = new JBTextField(40);
    field.getEmptyText().setText("Input for the program. Ctrl+D ends it.");
    field.setFont(EditorColorsManager.getInstance().getGlobalScheme().getFont(EditorFontType.PLAIN));
    field.getAccessibleContext().setAccessibleName("Input for the program");
    var row = new JPanel(new BorderLayout());
    row.setOpaque(false);
    row.add(field, BorderLayout.WEST);
    question = row;
    field.addActionListener(event -> answered(field.getText(), answer));
    field.addKeyListener(
        new KeyAdapter() {
          @Override
          public void keyPressed(KeyEvent event) {
            if (event.isControlDown() && event.getKeyCode() == KeyEvent.VK_D) {
              event.consume();
              answered(null, answer);
            }
          }
        });
    add(row);
    refresh();
    field.requestFocusInWindow();
  }

  private void answered(String line, Consumer<String> answer) {
    if (question == null) return;
    stopAsking();
    if (line != null) text(line + "\n", false);
    answer.accept(line);
  }

  void stopAsking() {
    if (question == null) return;
    remove(question);
    question = null;
    refresh();
  }

  private void put(JComponent part) {
    open = null;
    add(part);
    refresh();
  }

  private void refresh() {
    setVisible(getComponentCount() > 0);
    revalidate();
    repaint();
  }

  /** The text of a program, as in the console of the IDE. */
  private static final class Text extends JTextPane {
    Text() {
      setEditable(false);
      setOpaque(false);
      setBorder(JBUI.Borders.empty());
      setMargin(JBUI.emptyInsets());
      setFont(
          EditorColorsManager.getInstance().getGlobalScheme().getFont(EditorFontType.CONSOLE_PLAIN));
      getAccessibleContext().setAccessibleName("Output");
    }
  }

  /** Never wider than the notebook, and sharp on a dense screen. */
  private static final class Picture extends JComponent {
    private final BufferedImage image;

    Picture(BufferedImage image) {
      this.image = image;
    }

    @Override
    public Dimension getPreferredSize() {
      // Tiny pictures get larger pixels, so that people see them.
      var larger = Math.max(1, Math.min(8, 128 / Math.max(image.getWidth(), image.getHeight())));
      double width = JBUI.scale(image.getWidth() * larger);
      double height = JBUI.scale(image.getHeight() * larger);
      var parent = getParent() == null ? 0 : getParent().getWidth() - JBUI.scale(16);
      var room = parent > 0 ? parent : JBUI.scale(700);
      var share = Math.min(1, Math.min(room / width, JBUI.scale(600) / height));
      return new Dimension((int) (width * share), (int) (height * share));
    }

    @Override
    protected void paintComponent(Graphics graphics) {
      var g = (Graphics2D) graphics.create();
      var size = getPreferredSize();
      g.setRenderingHint(
          RenderingHints.KEY_INTERPOLATION,
          size.width > image.getWidth()
              ? RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR
              : RenderingHints.VALUE_INTERPOLATION_BICUBIC);
      g.drawImage(image, 0, 0, size.width, size.height, null);
      g.dispose();
    }
  }
}
