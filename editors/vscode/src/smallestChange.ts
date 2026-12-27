/**
 * The one part that differs between a file and its new text, so that Undo and
 * the marks of changes stay small. The new text has "\n", the file may have
 * "\r\n", and `from` and `to` are places in the file.
 */
export function smallestChange(file: string, text: string) {
  const wanted = file.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text;
  if (file === wanted) return;
  const shorter = Math.min(file.length, wanted.length);
  let start = 0;
  while (start < shorter && file[start] === wanted[start]) start++;
  // Never between the two halves of "\r\n" or of a character such as an emoji.
  const splits = (at: number) =>
    /[\r\ud800-\udbff]/.test(wanted[at - 1] ?? "") ||
    /[\r\ud800-\udbff]/.test(file[at - 1] ?? "");
  while (start > 0 && splits(start)) start--;
  let end = 0;
  while (
    end < shorter - start &&
    file[file.length - 1 - end] === wanted[wanted.length - 1 - end]
  )
    end++;
  while (end > 0 && /[\n\udc00-\udfff]/.test(wanted[wanted.length - end]))
    end--;
  return {
    from: start,
    to: file.length - end,
    text: wanted.slice(start, wanted.length - end),
  };
}
