package net.clovernotebook.ide;

import java.util.ArrayList;
import java.util.List;

/** What a program was told from outside. A later run gives it the same again. */
record Told(List<String> lines, boolean inputEnded, byte[] times) {
  static final Told NOTHING = new Told(List.of(), false, new byte[0]);

  Told and(Told later) {
    var all = new ArrayList<>(lines);
    all.addAll(later.lines);
    var both = new byte[times.length + later.times.length];
    System.arraycopy(times, 0, both, 0, times.length);
    System.arraycopy(later.times, 0, both, times.length, later.times.length);
    return new Told(all, inputEnded || later.inputEnded, both);
  }
}
