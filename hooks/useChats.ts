"use client";

import { useState, useEffect } from "react";
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  getDocs,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { FIRESTORE_COLLECTIONS } from "@/lib/constants";
import { auditFirestoreEvent } from "@/lib/firestore-audit";
import { getChatId } from "@/lib/chat-utils";
import type { Chat } from "@/types/chat";
import type { User } from "firebase/auth";

function isMissingIndexError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? "").toLowerCase();
  const code = String((err as { code?: string })?.code ?? "").toLowerCase();
  return msg.includes("index") || code.includes("failed-precondition");
}

export function useChats(user: User | null) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [chatsError, setChatsError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setChats([]);
      setChatsError(null);
      setLoading(false);
      return;
    }

    const chatsRef = collection(db, FIRESTORE_COLLECTIONS.CHATS);
    const q = query(
      chatsRef,
      where("participants", "array-contains", user.uid),
      orderBy("lastMessageAt", "desc")
    );

    auditFirestoreEvent({
      kind: "listener",
      source: "useChats",
      operation: "chatsSnapshot",
      phase: "subscribe",
      metadata: { orderedByLastMessage: true },
    });

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const chatList: Chat[] = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        })) as Chat[];
        setChats(chatList);
        setChatsError(null);
        setLoading(false);
      },
      async (err: { message?: string; code?: string }) => {
        auditFirestoreEvent({
          kind: "listener",
          source: "useChats",
          operation: "chatsSnapshot",
          phase: "error",
          metadata: { hasCode: Boolean(err?.code) },
        });
        setLoading(false);
        // Só faz fallback quando o problema for índice ausente.
        if (isMissingIndexError(err)) {
          console.warn("[useChats] Crie o índice no Firestore para melhor performance. Link no erro:", err.message);
          try {
            const simpleQ = query(chatsRef, where("participants", "array-contains", user.uid));
            const snap = await getDocs(simpleQ);
            const list: Chat[] = snap.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            })) as Chat[];
            list.sort((a, b) => {
              const at = a.lastMessageAt?.toMillis?.() ?? 0;
              const bt = b.lastMessageAt?.toMillis?.() ?? 0;
              return bt - at;
            });
            setChats(list);
            setChatsError(null);
            return;
          } catch (fallbackErr) {
            console.error("[useChats] Fallback também falhou:", fallbackErr);
            setChatsError("Não foi possível carregar as conversas. Verifique o console (F12).");
            return;
          }
        }

        console.error("[useChats] Erro na query de conversas:", err?.message || err);
        setChatsError(err?.message ?? "Erro ao carregar conversas");
      }
    );

    return () => {
      auditFirestoreEvent({
        kind: "listener",
        source: "useChats",
        operation: "chatsSnapshot",
        phase: "unsubscribe",
        metadata: { orderedByLastMessage: true },
      });
      unsubscribe();
    };
  }, [user?.uid]);

  const getOrCreateChat = async (otherUserId: string): Promise<string> => {
    if (!user) throw new Error("Not authenticated");

    const chatId = getChatId(user.uid, otherUserId);
    const chatRef = doc(db, FIRESTORE_COLLECTIONS.CHATS, chatId);

    const existingSnap = await getDoc(chatRef);
    if (existingSnap.exists()) return chatId;

    const participants = [user.uid, otherUserId].sort();
    auditFirestoreEvent({
      kind: "write",
      source: "useChats",
      operation: "createChat",
      phase: "start",
      metadata: { isNewChat: true, writesPlanned: 1 },
    });
    try {
      await setDoc(chatRef, {
        participants,
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
      });
      auditFirestoreEvent({
        kind: "write",
        source: "useChats",
        operation: "createChat",
        phase: "success",
        metadata: { isNewChat: true, writesCommitted: 1 },
      });
    } catch (error) {
      auditFirestoreEvent({
        kind: "write",
        source: "useChats",
        operation: "createChat",
        phase: "error",
        metadata: { isNewChat: true, writesPlanned: 1 },
      });
      throw error;
    }

    return chatId;
  };

  /** Apaga a conversa e todas as mensagens. O contato continua na lista (não remove de contacts). */
  const deleteChat = async (chatId: string) => {
    if (!user) throw new Error("Not authenticated");
    const messagesRef = collection(
      db,
      FIRESTORE_COLLECTIONS.CHATS,
      chatId,
      FIRESTORE_COLLECTIONS.MESSAGES
    );
    const snapshot = await getDocs(messagesRef);
    const BATCH_SIZE = 500;
    auditFirestoreEvent({
      kind: "write",
      source: "useChats",
      operation: "deleteChat",
      phase: "start",
      metadata: {
        messageDocsToDelete: snapshot.docs.length,
        batchSize: BATCH_SIZE,
      },
    });
    try {
      for (let i = 0; i < snapshot.docs.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        const chunk = snapshot.docs.slice(i, i + BATCH_SIZE);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      const chatRef = doc(db, FIRESTORE_COLLECTIONS.CHATS, chatId);
      const finalBatch = writeBatch(db);
      finalBatch.delete(chatRef);
      await finalBatch.commit();
      auditFirestoreEvent({
        kind: "write",
        source: "useChats",
        operation: "deleteChat",
        phase: "success",
        metadata: {
          deletedMessages: snapshot.docs.length,
          totalWrites: snapshot.docs.length + 1,
        },
      });
    } catch (error) {
      auditFirestoreEvent({
        kind: "write",
        source: "useChats",
        operation: "deleteChat",
        phase: "error",
        metadata: {
          messageDocsToDelete: snapshot.docs.length,
          batchSize: BATCH_SIZE,
        },
      });
      throw error;
    }
  };

  return {
    chats,
    loading,
    chatsError,
    getOrCreateChat,
    deleteChat,
  };
}
