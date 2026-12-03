/**
 * Pure rules for the chat session list: which sessions show, what a selection looks like, and how a rename or delete
 * changes the list. The screen keeps the state; these functions take it as arguments so they can be tested.
 */

export type Session = {
  id: string;
  title: string;
  updatedAt: string;
};

/**
 * The sessions to show. A draft session (a chat that has not been saved yet) is not in the server's list, so it is added
 * at the top while it is the active one. Then sessions are filtered by title, ignoring case.
 */
export function visibleSessions(sessions: Session[], current: Session | null, draftId: string, query: string): Session[] {
  const all = [...sessions];
  if (current && current.id === draftId && !all.some((s) => s.id === draftId)) {
    all.unshift(current);
  }
  const needle = query.toLowerCase();
  return all.filter((s) => s.title.toLowerCase().includes(needle));
}

/** Add `id` to the selection, or remove it if it is already there. */
export function toggleSelected(selected: string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
}

/** True when every visible session is selected. False for an empty list: "select all" has nothing to select. */
export function allSelected(visible: Session[], selected: string[]): boolean {
  return visible.length > 0 && selected.length === visible.length;
}

/** Selection after "select all" is switched on or off. */
export function selectAll(visible: Session[], on: boolean): string[] {
  return on ? visible.map((s) => s.id) : [];
}

/** The sessions left after deleting `ids`. */
export function withoutSessions(sessions: Session[], ids: string[]): Session[] {
  return sessions.filter((s) => !ids.includes(s.id));
}

/** The sessions with `id` renamed to `title`, and moved no further: order is the server's. */
export function renamedSession(sessions: Session[], id: string, title: string): Session[] {
  return sessions.map((s) => (s.id === id ? { ...s, title } : s));
}

/** Put `session` at the top, replacing any earlier copy. Used when a message makes a session the most recent. */
export function promoted(sessions: Session[], session: Session): Session[] {
  return [session, ...sessions.filter((s) => s.id !== session.id)];
}

/** The query string value for deleting several sessions at once. */
export function idsParam(ids: string[]): string {
  return ids.join(",");
}
