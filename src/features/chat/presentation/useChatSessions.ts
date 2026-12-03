import { useEffect, useEffectEvent, useState } from "react";
import { useTranslations } from "next-intl";
import { apiErrorMessage, apiRequest, isAbortError } from "@/shared/client/api";
import { useLatestRequest } from "@/shared/client/hooks";
import { API_ROUTES, withQuery } from "@/shared/config/routes";
import { DRAFT_CHAT_SESSION_ID } from "@/shared/config/chat";
import { useConfirm, useToast } from "@/shared/ui/components";
import type { ChatMessage } from "@/shared/ui/chat";
import {
  allSelected,
  idsParam,
  renamedSession,
  selectAll,
  toggleSelected,
  visibleSessions,
  withoutSessions,
  type Session,
} from "./chatSessions";

interface Options {
  /** Replace the messages on screen, after loading a session. */
  setMessages: (messages: ChatMessage[]) => void;
  /** Called when the list is about to be replaced, to ignore replies still on their way for the previous session. */
  onViewChange: () => void;
}

/**
 * The chat session list: loading a session and its messages, creating, renaming and deleting sessions (one at a time or
 * several in "manage" mode), the search box, and which session is open. Only the latest load is accepted, so switching
 * quickly between sessions cannot show an older session's messages.
 */
export function useChatSessions({ setMessages, onViewChange }: Options) {
  const t = useTranslations("chat");
  const tc = useTranslations("common");
  const confirm = useConfirm();
  const toast = useToast();
  const nextLoadSignal = useLatestRequest();

  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);

  // Renaming
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitleText, setEditTitleText] = useState("");

  // Selecting several sessions to delete
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);

  /** Load the session list and messages for targetSessionId or the most recent session. Accept only the latest load. */
  const loadData = async (targetSessionId?: string) => {
    onViewChange();
    const signal = nextLoadSignal();
    try {
      const url = targetSessionId ? withQuery(API_ROUTES.chat, { sessionId: targetSessionId }) : API_ROUTES.chat;
      const data = await apiRequest<{ sessions?: Session[]; session?: Session | null; messages?: ChatMessage[] }>(url, { signal });
      setSessions(data.sessions || []);
      setCurrentSession(data.session || null);
      setMessages(data.messages || []);
    } catch (e) {
      if (!isAbortError(e)) toast.error(apiErrorMessage(e, t("message.loadError")));
    }
  };

  // Load on mount. useEffectEvent calls the latest loadData without subscribing to its changing identity.
  const loadOnMount = useEffectEvent(() => loadData());
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the chat once on mount
    loadOnMount();
  }, []);

  const handleNewSession = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ session: Session }>(API_ROUTES.chat, { method: "POST", body: { newSession: true } });
      await loadData(data.session.id);
    } catch (e) {
      toast.error(apiErrorMessage(e, t("message.loadError")));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirm({ message: t("sidebar.confirmDelete"), confirmLabel: tc("action.delete") }))) return;
    try {
      await apiRequest(withQuery(API_ROUTES.chat, { sessionId }), { method: "DELETE" });
      if (currentSession?.id === sessionId) {
        await loadData();
      } else {
        setSessions((prev) => withoutSessions(prev, [sessionId]));
      }
    } catch (err) {
      toast.error(apiErrorMessage(err, t("sidebar.deleteFailed")));
    }
  };

  const handleBulkDeleteSessions = async () => {
    if (selectedSessionIds.length === 0) return;
    if (
      !(await confirm({
        message: t("sidebar.confirmBulkDelete", { count: String(selectedSessionIds.length) }),
        confirmLabel: tc("action.delete"),
      }))
    )
      return;

    try {
      await apiRequest(withQuery(API_ROUTES.chat, { sessionId: idsParam(selectedSessionIds) }), { method: "DELETE" });
      const isActiveSessionDeleted = selectedSessionIds.includes(currentSession?.id || "");
      setSessions((prev) => withoutSessions(prev, selectedSessionIds));
      setSelectedSessionIds([]);
      setIsMultiSelectMode(false);
      if (isActiveSessionDeleted) await loadData();
    } catch (err) {
      toast.error(apiErrorMessage(err, t("sidebar.deleteFailed")));
    }
  };

  const startRenameSession = (session: Session, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditTitleText(session.title);
  };

  const handleSaveTitle = async (sessionId: string) => {
    const title = editTitleText.trim();
    if (!title) return;
    try {
      const res = await fetch(API_ROUTES.chat, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, title }),
      });
      if (res.ok) {
        setSessions((prev) => renamedSession(prev, sessionId, title));
        if (currentSession?.id === sessionId) {
          setCurrentSession((prev) => (prev ? { ...prev, title } : null));
        }
        setEditingSessionId(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const filteredSessions = visibleSessions(sessions, currentSession, DRAFT_CHAT_SESSION_ID, searchQuery);

  /** Clicking a row opens that session, or in manage mode ticks it. Ignored while a title is being edited. */
  const handleSelectSession = (sessionId: string) => {
    if (editingSessionId) return;
    if (isMultiSelectMode) {
      setSelectedSessionIds((prev) => toggleSelected(prev, sessionId));
      return;
    }
    void loadData(sessionId);
  };

  /** The "manage" button: switch the mode and start with nothing selected. */
  const toggleMultiSelectMode = () => {
    setIsMultiSelectMode(!isMultiSelectMode);
    setSelectedSessionIds([]);
  };

  /** The "select all" checkbox. */
  const setAllSelected = (on: boolean) => setSelectedSessionIds(selectAll(filteredSessions, on));

  return {
    sessions, setSessions, currentSession, setCurrentSession, filteredSessions,
    searchQuery, setSearchQuery, loading,
    editingSessionId, editTitleText, setEditTitleText,
    isMultiSelectMode, selectedSessionIds, areAllSelected: allSelected(filteredSessions, selectedSessionIds),
    handleNewSession, handleDeleteSession, handleBulkDeleteSessions, startRenameSession, handleSaveTitle,
    handleSelectSession, toggleMultiSelectMode, setAllSelected,
  };
}
