package net.clovernotebook.ide;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class SmallestChangeTest {
  @Test
  public void findsOnlyWhatDiffers() {
    assertNull(SmallestChange.between("same", "same"));
    assertEquals(new SmallestChange(2, 3, "X"), SmallestChange.between("abcd", "abXd"));
    assertEquals(new SmallestChange(2, 2, "a"), SmallestChange.between("aa", "aaa"));
    assertEquals(new SmallestChange(1, 2, ""), SmallestChange.between("aa", "a"));
    assertEquals(new SmallestChange(0, 0, "new"), SmallestChange.between("", "new"));
  }

  @Test
  public void keepsEmojiWhole() {
    // These two share their first half, and the next two their second.
    assertEquals(new SmallestChange(1, 3, "😁"), SmallestChange.between("a😀b", "a😁b"));
    assertEquals(new SmallestChange(0, 2, "🀀"), SmallestChange.between("😀", "🀀"));
  }
}
