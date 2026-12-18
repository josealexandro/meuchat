"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { ChatLayout } from "@/components/chat/ChatLayout";
import { ContactsList } from "@/components/chat/ContactsList";
import { NewConversationModal } from "@/components/chat/NewConversationModal";
import { MessageList } from "@/components/chat/MessageList";
import { MessageInput } from "@/components/chat/MessageInput";
import { NotificationPrompt } from "@/components/notifications/NotificationPrompt";
import { useAuth } from "@/providers/AuthProvider";
import { Avatar } from "@/components/ui/Avatar";
import { useChats } from "@/hooks/useChats";
import { useUsers } from "@/hooks/useUsers";
import { useMessages } from "@/hooks/useMessages";

function readAtKey(uid?: string | null) {
  return `meuchat-read-at:${uid ?? "anon"}`;
}

function ChatPageContent() {
  const searchParams = useSearchParams();
  const { user, signOut } = useAuth();
  const {
    chats,
    loading: chatsLoading,
    chatsError,
    getOrCreateChat,
    deleteChat,
  } = useChats(user ?? null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [selectedOtherUserId, setSelectedOtherUserId] = useState<string | null>(null);
  const [newConversationOpen, setNewConversationOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [readAt, setReadAt] = useState<Record<string, number>>({});
  const menuRef = useRef<HTMLDivElement>(null);

  // Carrega o "lido até" local (por aparelho) para marcar conversas não lidas.
  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(readAtKey(user.uid));
      setReadAt(raw ? JSON.parse(raw) : {});
    } catch {
      setReadAt({});
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setMenuOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  const participantIds = useMemo(() => {
    const ids = new Set<string>();
    for (const chat of chats) {
      for (const participantId of chat.participants) {
        if (participantId && participantId !== user?.uid) ids.add(participantId);
      }
    }
    if (selectedOtherUserId && selectedOtherUserId !== user?.uid) {
      ids.add(selectedOtherUserId);
    }
    return Array.from(ids).sort();
  }, [chats, selectedOtherUserId, user?.uid]);

  const { users, loading: usersLoading, lookupByEmail } = useUsers(user?.uid ?? null, participantIds);

  const { messages, error, sendMessage, sendAudioMessage } = useMessages(user ?? null, selectedChatId);

  useEffect(() => {
    const chatFromUrl = searchParams.get("chat");
    if (chatFromUrl) {
      setSelectedChatId(chatFromUrl);
      const chat = chats.find((c) => c.id === chatFromUrl);
      if (chat) setSelectedOtherUserId(chat.participants.find((p) => p !== user?.uid) ?? null);
    }
  }, [searchParams, chats, user?.uid]);

  const selectedChat = chats.find((c) => c.id === selectedChatId);
  const otherParticipantId = selectedChat?.participants.find((p) => p !== user?.uid) ?? selectedOtherUserId;
  const otherUser = users.find((u) => u.id === otherParticipantId);
  const displayName = otherUser?.displayName || otherUser?.email || "Contato";
  const firstName =
    (user?.displayName?.trim() || user?.email || "").split(/[\s@]+/)[0] || "";

  const markRead = useCallback(
    (chatId: string, lastTs: number) => {
      setReadAt((prev) => {
        if ((prev[chatId] ?? 0) >= lastTs) return prev;
        const next = { ...prev, [chatId]: Math.max(Date.now(), lastTs) };
        try {
          localStorage.setItem(readAtKey(user?.uid), JSON.stringify(next));
        } catch {
          /* ignora falha de storage */
        }
        return next;
      });
    },
    [user?.uid]
  );

  // Conversa aberta conta como lida (inclusive quando chega mensagem com ela aberta).
  useEffect(() => {
    if (!selectedChatId) return;
    const lastTs = selectedChat?.lastMessageAt?.toMillis?.() ?? 0;
    if (lastTs > 0) markRead(selectedChatId, lastTs);
  }, [selectedChatId, selectedChat?.lastMessageAt, markRead]);

  const unreadChatIds = useMemo(() => {
    const set = new Set<string>();
    for (const chat of chats) {
      const ts = chat.lastMessageAt?.toMillis?.() ?? 0;
      if (ts > 0 && ts > (readAt[chat.id] ?? 0)) set.add(chat.id);
    }
    return set;
  }, [chats, readAt]);

  const handleStartConversation = async (otherUserId: string) => {
    try {
      const chatId = await getOrCreateChat(otherUserId);
      setSelectedChatId(chatId);
      setSelectedOtherUserId(otherUserId);
    } catch (err) {
      console.error("Erro ao iniciar conversa:", err);
    }
  };

  const handleStartChatByEmail = async (email: string): Promise<{ ok: boolean; error?: string }> => {
    const found = await lookupByEmail(email);
    if (!found) return { ok: false, error: "Usuário não encontrado" };
    if (found.id === user?.uid) return { ok: false, error: "Você não pode enviar mensagem para si mesmo" };
    await handleStartConversation(found.id);
    return { ok: true };
  };

  const handleSelectChat = (chatId: string) => {
    setSelectedChatId(chatId);
    const chat = chats.find((c) => c.id === chatId);
    setSelectedOtherUserId(chat?.participants.find((p) => p !== user?.uid) ?? null);
  };

  const handleBack = () => {
    setSelectedChatId(null);
    setSelectedOtherUserId(null);
  };

  const handleDeleteChat = async (chatId: string) => {
    await deleteChat(chatId);
    if (selectedChatId === chatId) {
      handleBack();
    }
  };

  const handleSendMessage = async (text: string) => {
    try {
      await sendMessage(text);
    } catch (err) {
      console.error("Erro ao enviar mensagem:", err);
    }
  };

  const handleSendAudio = async (blob: Blob, durationMs: number) => {
    try {
      await sendAudioMessage(blob, durationMs);
    } catch (err) {
      console.error("Erro ao enviar áudio:", err);
    }
  };

  const showListOnMobile = !selectedChatId;

  return (
    <div className="flex h-[100dvh]">
      {/* Sidebar - hidden on mobile when chat is open */}
      <aside
        className={`
          shrink-0 flex-col border-r border-white/10 bg-primary-900/60 backdrop-blur
          md:flex md:w-80
          ${showListOnMobile ? "flex w-full" : "hidden"}
        `}
      >
        <div className="relative flex flex-col h-full">
          {/* Cabeçalho: saudação + engrenagem */}
          <div className="shrink-0 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 flex items-center gap-3">
            <Avatar
              photoURL={user?.photoURL ?? null}
              displayName={user?.displayName ?? null}
              email={user?.email ?? ""}
              variant="tile"
              size="md"
              seed={user?.displayName || user?.email || "me"}
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-white/50 leading-tight">Olá,</p>
              <p className="text-lg font-semibold text-white truncate leading-tight">{firstName}</p>
            </div>
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Configurações"
                className="w-10 h-10 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 active:bg-white/15 touch-manipulation"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 py-1 min-w-[180px] rounded-xl bg-primary-800 border border-white/10 shadow-xl z-50">
                  <Link
                    href="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="w-full text-left px-4 py-3 text-sm text-white hover:bg-white/10 flex items-center gap-2 touch-manipulation"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    Meu perfil
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      signOut();
                    }}
                    className="w-full text-left px-4 py-3 text-sm text-red-200 hover:bg-red-500/20 flex items-center gap-2 touch-manipulation"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    Sair
                  </button>
                </div>
              )}
            </div>
          </div>

          <NotificationPrompt />
          {chatsError && (
            <div className="px-3 py-2 bg-amber-500/20 text-amber-100 text-xs rounded mx-2 mt-2">
              {chatsError} Abra o console (F12) para detalhes.
            </div>
          )}

          <div className="flex-1 min-h-0">
            <ContactsList
              chats={chats}
              users={users}
              currentUserId={user?.uid ?? ""}
              selectedChatId={selectedChatId}
              unreadChatIds={unreadChatIds}
              onSelectChat={handleSelectChat}
              onDeleteChat={handleDeleteChat}
              onOpenNewConversation={() => setNewConversationOpen(true)}
              loading={chatsLoading || usersLoading}
            />
          </div>

          {/* Botão flutuante "Nova conversa" */}
          <button
            type="button"
            onClick={() => setNewConversationOpen(true)}
            className="absolute right-4 bottom-24 md:bottom-4 z-30 flex items-center gap-2 pl-3 pr-5 py-3 rounded-full bg-accent-500 hover:bg-accent-600 active:bg-accent-600 text-white font-medium text-sm shadow-lg shadow-accent-500/25 touch-manipulation"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nova conversa
          </button>

          {/* Barra de navegação inferior (mobile) */}
          <nav className="md:hidden shrink-0 border-t border-white/10 bg-primary-900/95 backdrop-blur px-2 pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-around py-2">
              <button
                type="button"
                aria-label="Conversas"
                aria-current="page"
                className="w-12 h-12 flex items-center justify-center rounded-xl text-accent-400 touch-manipulation"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </button>
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Em breve"
                className="w-12 h-12 flex items-center justify-center rounded-xl text-white/30 cursor-not-allowed"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </button>
              <button
                type="button"
                disabled
                aria-disabled="true"
                title="Em breve"
                className="w-12 h-12 flex items-center justify-center rounded-xl text-white/30 cursor-not-allowed"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </button>
              <Link
                href="/profile"
                aria-label="Perfil"
                className="w-12 h-12 flex items-center justify-center rounded-xl text-white/50 hover:text-white touch-manipulation"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </Link>
            </div>
          </nav>

          <NewConversationModal
            isOpen={newConversationOpen}
            onClose={() => setNewConversationOpen(false)}
            onStart={handleStartChatByEmail}
          />
        </div>
      </aside>

      {/* Chat area - hidden on mobile when list is shown */}
      <main
        className={`
          flex-1 flex flex-col min-w-0 min-h-0
          ${showListOnMobile ? "hidden md:flex" : "flex"}
        `}
      >
        {selectedChatId ? (
          <>
            <ChatLayout
              header={
                <div className="flex items-center gap-2 px-3 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 border-b border-white/10 bg-primary-900/80 backdrop-blur shrink-0">
                  <button
                    onClick={handleBack}
                    className="md:hidden p-2 -ml-1 rounded-lg text-white/80 active:bg-white/10 touch-manipulation"
                    aria-label="Voltar"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  {otherUser && (
                    <Avatar
                      photoURL={otherUser.photoURL ?? null}
                      displayName={otherUser.displayName ?? null}
                      email={otherUser.email ?? ""}
                      variant="tile"
                      size="sm"
                      seed={otherParticipantId || displayName}
                    />
                  )}
                  <h2 className="flex-1 text-lg font-semibold text-white truncate min-w-0">
                    {displayName}
                  </h2>
                </div>
              }
              input={
                <MessageInput
                  onSend={handleSendMessage}
                  onSendAudio={handleSendAudio}
                  disabled={!selectedChatId || !user}
                />
              }
            >
              {error && (
                <div className="p-3 mx-3 mt-3 rounded-lg bg-red-500/20 text-red-100 text-sm">
                  {error}
                </div>
              )}
              <MessageList messages={messages} currentUserId={user?.uid ?? ""} />
            </ChatLayout>
          </>
        ) : (
          <div className="hidden md:flex flex-1 items-center justify-center text-white/60">
            <div className="text-center p-8">
              <p className="text-lg mb-2">Selecione uma conversa</p>
              <p className="text-sm">Use &quot;Nova conversa&quot; para enviar mensagem por e-mail ou escolha na lista.</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function ChatPage() {
  return (
    <ProtectedRoute>
      <ChatPageContent />
    </ProtectedRoute>
  );
}
