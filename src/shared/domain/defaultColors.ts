/**
 * Default colours for new tags, accounts, categories, events and sticky notes, as plain hex values.
 *
 * These are saved to the database, and domain and application code needs them to fill in a missing colour. They live
 * here, not in shared/theme, because the theme is presentation: domain and application must not depend on it. The
 * theme re-exports them, so screens keep importing from there.
 *
 * Keep each value equal to the matching brand colour in shared/theme/tokens.ts. palettes.test.ts checks that.
 */
/** Typed as plain strings, not literals: callers keep these in state that the user can later change. */
export const defaultColors: { tag: string; event: string; note: string } = {
  /** The brand purple. */
  tag: "#A172FD",
  /** A deeper purple. */
  event: "#8B5CF6",
  /** The pale yellow of a sticky note. */
  note: "#fdfd96",
};
