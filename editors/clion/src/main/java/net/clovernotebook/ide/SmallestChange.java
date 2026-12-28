package net.clovernotebook.ide;

/**
 * The one part that differs between a file and its new text, so that Undo and the marks of changes
 * stay small.
 */
record SmallestChange(int from, int to, String text) {
  /** Null if both are the same. */
  static SmallestChange between(CharSequence file, String text) {
    var shorter = Math.min(file.length(), text.length());
    var start = 0;
    while (start < shorter && file.charAt(start) == text.charAt(start)) start++;
    if (start == file.length() && start == text.length()) return null;
    // Never between the two halves of a character such as an emoji.
    if (start > 0 && Character.isHighSurrogate(text.charAt(start - 1))) start--;
    var end = 0;
    while (end < shorter - start
        && file.charAt(file.length() - 1 - end) == text.charAt(text.length() - 1 - end)) end++;
    if (end > 0 && Character.isLowSurrogate(text.charAt(text.length() - end))) end--;
    return new SmallestChange(
        start, file.length() - end, text.substring(start, text.length() - end));
  }
}
