/**
 * Which option an arrow key selects in a radio group, per the WAI-ARIA authoring practices: the right and down arrows
 * go to the next option, the left and up arrows to the previous one, both wrap around, and Home and End jump to the
 * ends. Returns null for any other key, which the group leaves alone.
 */
export function nextRadioIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
