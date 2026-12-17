"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import type { Timestamp } from "firebase/firestore";
import type { Chat } from "@/types/chat";
import type { AppUser } from "@/types/user";
import { Avatar } from "@/components/ui/Avatar";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface ContactsListProps {
  chats: Chat[];
  users: AppUser[];
  currentUserId: string;
  selectedChatId: string | null;
  unreadChatIds: Set<string>;
  onSelectChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => Promise<void>;
  onOpenNewConversation: () => void;
  loading?: boolean;
}

type Filter = "all" | "unread" | "groups";

function getOtherParticipant(chat: Chat, currentUserId: string): string {
  return chat.participants.find((p) => p !== currentUserId) ?? "";
}

function formatListTime(ts?: Timestamp): string {
  if (!ts) return "";
  const date = ts.toDate?.();
  if (!date) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Ontem";
  const diffDays = (now.getTime() - date.getTime()) / 86400000;
  if (diffDays < 7) {
    const weekday = date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    return weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "unread", label: "Não lidas" },
  { key: "groups", label: "Grupos" },
];

export function ContactsList({
  chats,
  users,
  currentUserId,
  selectedChatId,
  unreadChatIds,
  onSelectChat,
  onDeleteChat,
  onOpenNewConversation,
  loading,
}: ContactsListProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [menuOpenChatId, setMenuOpenChatId] = useState<string | null>(null);
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null);
  const [deletingChatId, setDeletingChatId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpenChatId) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setMenuOpenChatId(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuOpenChatId]);

  const getUserName = (userId: string) => {
    const u = users.find((usr) => usr.id === userId);
    return u?.displayName || u?.email || "Contato";
  };

  const visibleChats = useMemo(() => {
    const term = search.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filter === "groups") return false;
      if (filter === "unread" && !unreadChatIds.has(chat.id)) return false;
      if (!term) return true;
      const otherUserId = getOtherParticipant(chat, currentUserId);
      const name = getUserName(otherUserId).toLowerCase();
      const last = (chat.lastMessage ?? "").toLowerCase();
      return name.includes(term) || last.includes(term);
    });
  }, [chats, search, filter, unreadChatIds, currentUserId, users]);

  const handleConfirmDelete = async () => {
    if (!confirmDeleteChatId) return;
    setDeletingChatId(confirmDeleteChatId);
    try {
      await onDeleteChat(confirmDeleteChatId);
      setConfirmDeleteChatId(null);
    } catch (err) {
      console.error("Erro ao apagar conversa:", err);
    } finally {
      setDeletingChatId(null);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Busca */}
      <div className="px-3 pt-1 pb-2 shrink-0">
        <div className="relative">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar conversas"
            className="w-full rounded-2xl bg-white/[0.06] border border-white/[0.06] pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-accent-500/60"
          />
        </div>
      </div>

      {/* Filtros */}
      <div className="px-3 pb-2 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-colors touch-manipulation ${
                active
                  ? "bg-accent-500 text-white"
                  : "bg-white/[0.06] text-white/70 hover:bg-white/10"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Lista */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-28 md:pb-4">
        {loading ? (
          <div className="p-4 text-center text-white/60 text-sm">Carregando...</div>
        ) : visibleChats.length > 0 ? (
          visibleChats.map((chat) => {
            const otherUserId = getOtherParticipant(chat, currentUserId);
            const otherUser = users.find((u) => u.id === otherUserId);
            const name = getUserName(otherUserId);
            const isMenuOpen = menuOpenChatId === chat.id;
            const isSelected = selectedChatId === chat.id;
            const isUnread = unreadChatIds.has(chat.id);
            return (
              <div
                key={chat.id}
                className={`group relative flex items-center rounded-2xl transition-colors ${
                  isSelected ? "bg-white/10" : "hover:bg-white/[0.05]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className="flex-1 min-w-0 text-left px-3 py-2.5 flex items-center gap-3 touch-manipulation"
                >
                  <Avatar
                    photoURL={otherUser?.photoURL ?? null}
                    displayName={otherUser?.displayName ?? null}
                    email={otherUser?.email ?? ""}
                    variant="tile"
                    size="md"
                    seed={otherUserId || name}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[15px] text-white truncate">
                        {name}
                      </span>
                      <span className="text-xs text-white/45 shrink-0">
                        {formatListTime(chat.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span
                        className={`text-sm truncate ${
                          isUnread ? "text-white/90 font-medium" : "text-white/50"
                        }`}
                      >
                        {chat.lastMessage || "Sem mensagens ainda"}
                      </span>
                      {isUnread && (
                        <span className="shrink-0 w-2.5 h-2.5 rounded-full bg-accent-500" />
                      )}
                    </div>
                  </div>
                </button>

                <div
                  className="relative flex items-center shrink-0 pr-1"
                  ref={isMenuOpen ? menuRef : undefined}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpenChatId(isMenuOpen ? null : chat.id);
                    }}
                    className="w-9 h-9 rounded-full text-white/40 hover:text-white hover:bg-white/10 flex items-center justify-center touch-manipulation"
                    aria-label="Opções da conversa"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="12" cy="5" r="1.6" />
                      <circle cx="12" cy="12" r="1.6" />
                      <circle cx="12" cy="19" r="1.6" />
                    </svg>
                  </button>
                  {isMenuOpen && (
                    <div className="absolute right-0 top-full mt-1 py-1 min-w-[180px] rounded-xl bg-primary-800 border border-white/10 shadow-xl z-50">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpenChatId(null);
                          setConfirmDeleteChatId(chat.id);
                        }}
                        className="w-full text-left px-4 py-3 text-sm text-red-200 hover:bg-red-500/20 flex items-center gap-2 touch-manipulation"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M3 6h18" />
                          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        </svg>
                        Apagar conversa
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <div className="px-4 py-10 text-center text-sm text-white/50">
            {filter === "groups"
              ? "Você ainda não tem grupos."
              : filter === "unread"
              ? "Nenhuma conversa não lida."
              : search.trim()
              ? "Nenhuma conversa encontrada."
              : "Nenhuma conversa ainda. Toque em \"Nova conversa\" para começar."}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteChatId !== null}
        title="Apagar conversa?"
        description="O contato continuará na sua lista. Apenas as mensagens desta conversa serão removidas."
        confirmLabel="Apagar"
        cancelLabel="Cancelar"
        variant="danger"
        loading={deletingChatId !== null}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteChatId(null)}
      />
    </div>
  );
}
