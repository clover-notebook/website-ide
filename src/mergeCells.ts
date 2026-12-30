import type { Cell } from "./model.ts";

/**
 * A change of the cells that was made from `shown`, for the cells as they are
 * now. Outputs, or cells of someone else, can have arrived in between.
 */
export function mergeCells(shown: Cell[], next: Cell[], now: Cell[]): Cell[] {
  if (shown === now) return next;
  const before = new Map(shown.map((cell) => [cell.id, cell]));
  const current = new Map(now.map((cell) => [cell.id, cell]));
  const merged = next.flatMap((cell) => {
    const was = before.get(cell.id);
    const is = current.get(cell.id);
    if (!was) return cell;
    // Deleted meanwhile.
    if (!is) return [];
    // Unchanged here, so only its place counts.
    if (was === cell) return is;
    const result: Record<string, unknown> = { ...is };
    const keys = new Set([...Object.keys(was), ...Object.keys(cell)]);
    for (const key of keys as Set<keyof Cell>)
      if (was[key] !== cell[key]) result[key] = cell[key];
    return result as unknown as Cell;
  });
  // New ones stay behind the cell that they were added behind.
  now.forEach((cell, i) => {
    if (before.has(cell.id)) return;
    const previous = now[i - 1]?.id;
    merged.splice(merged.findIndex(({ id }) => id === previous) + 1, 0, cell);
  });
  return merged;
}
