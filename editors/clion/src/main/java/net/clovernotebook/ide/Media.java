package net.clovernotebook.ide;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import javax.imageio.ImageIO;

/** The pictures and sounds of a run, with the limits of src/runtime/mediaRecorder.ts. */
final class Media {
  record Picture(String title, int width, int height, byte[] png) {}

  /** `samples` has 16 bits for each, the lower half first. */
  record Sound(String title, int channels, int rate, byte[] samples) {
    double seconds() {
      return samples.length / 2.0 / channels / rate;
    }
  }

  private static final int MOST = 24;
  private static final int LARGEST_SIDE = 4096;
  private static final long MOST_PICTURE_BYTES = 32 << 20;
  private static final long MOST_SOUND_BYTES = 64 << 20;

  private int pictures, sounds;
  private long pictureBytes, soundBytes;

  void nextCell() {
    pictures = sounds = 0;
  }

  Picture picture(String title, ByteBuffer pixels, int width, int height, int channels) {
    if (width < 1 || height < 1 || width > LARGEST_SIDE || height > LARGEST_SIDE)
      throw new Charts.Refused("show_picture needs a size from 1 to 4096 pixels.");
    if (channels < 1 || channels > 4)
      throw new Charts.Refused("show_picture needs 1, 2, 3 or 4 channels.");
    if (pixels.remaining() < width * height * channels)
      throw new Charts.Refused(
          "show_picture does not point to enough data. Check the pointer and the sizes.");
    if (++pictures > MOST)
      throw new Charts.Refused("A cell or program can show up to 24 pictures.");
    var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
    var row = new int[width];
    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        var red = pixels.get() & 255;
        var alone = channels < 3;
        var alpha = alone && channels == 2 ? pixels.get() & 255 : 255;
        var green = alone ? red : pixels.get() & 255;
        var blue = alone ? red : pixels.get() & 255;
        if (channels == 4) alpha = pixels.get() & 255;
        row[x] = alpha << 24 | red << 16 | green << 8 | blue;
      }
      image.setRGB(0, y, width, 1, row, 0, width);
    }
    var png = new ByteArrayOutputStream();
    try {
      ImageIO.write(image, "png", png);
    } catch (IOException error) {
      throw new Charts.Refused("The picture could not be saved: " + error.getMessage());
    }
    if ((pictureBytes += png.size()) > MOST_PICTURE_BYTES)
      throw new Charts.Refused("The pictures of one run can take up to 32 MiB.");
    return new Picture(title == null ? "" : title, width, height, png.toByteArray());
  }

  Sound sound(String title, float[] samples, int frames, int channels, int rate) {
    if (channels < 1 || channels > 2)
      throw new Charts.Refused("play_sound needs 1 or 2 channels.");
    if (rate < 3000 || rate > 192_000)
      throw new Charts.Refused("play_sound needs a rate from 3,000 to 192,000.");
    if (frames < 1) throw new Charts.Refused("play_sound needs at least one frame.");
    if (samples.length < (long) frames * channels)
      throw new Charts.Refused(
          "play_sound does not point to enough data. Check the pointer and the sizes.");
    if (++sounds > MOST) throw new Charts.Refused("A cell or program can add up to 24 sounds.");
    if ((soundBytes += samples.length * 2L) > MOST_SOUND_BYTES)
      throw new Charts.Refused("The sounds of one run can take up to 64 MiB.");
    var bytes = new byte[samples.length * 2];
    for (var i = 0; i < samples.length; i++) {
      var value = Float.isNaN(samples[i]) ? 0 : Math.clamp(samples[i], -1f, 1f);
      var whole = Math.round(value * 32767);
      bytes[2 * i] = (byte) whole;
      bytes[2 * i + 1] = (byte) (whole >> 8);
    }
    return new Sound(title == null ? "" : title, channels, rate, bytes);
  }
}
