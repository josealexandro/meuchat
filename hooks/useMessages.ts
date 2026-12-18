"use client";

import { useState, useEffect } from "react";
import {
  collection,
  doc,
  query,
  limit,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { db, storage } from "@/lib/firebase";
import { FIRESTORE_COLLECTIONS } from "@/lib/constants";
import { auditFirestoreEvent } from "@/lib/firestore-audit";
import type { Message } from "@/types/message";
import type { User } from "firebase/auth";

const INITIAL_MESSAGES_LIMIT = 50;

export function useMessages(user: User | null, chatId: string | null) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !chatId) {
      setMessages([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const messagesRef = collection(
      db,
      FIRESTORE_COLLECTIONS.CHATS,
      chatId,
      FIRESTORE_COLLECTIONS.MESSAGES
    );
    const q = query(
      messagesRef,
      orderBy("createdAt", "desc"),
      limit(INITIAL_MESSAGES_LIMIT)
    );

    auditFirestoreEvent({
      kind: "listener",
      source: "useMessages",
      operation: "messagesSnapshot",
      phase: "subscribe",
      metadata: { hasChat: true, limit: INITIAL_MESSAGES_LIMIT },
    });

    const unsubscribe = onSnapshot(
      q,
      (snapshot: QuerySnapshot<DocumentData>) => {
        const msgs: Message[] = snapshot.docs
          .map((messageDoc: QueryDocumentSnapshot<DocumentData>) => ({
            id: messageDoc.id,
            ...messageDoc.data(),
          }))
          .reverse() as Message[];
        setMessages(msgs);
        setLoading(false);
        setError(null);
      },
      (err: Error) => {
        auditFirestoreEvent({
          kind: "listener",
          source: "useMessages",
          operation: "messagesSnapshot",
          phase: "error",
          metadata: { hasChat: true },
        });
        setError(err.message);
        setLoading(false);
      }
    );

    return () => {
      auditFirestoreEvent({
        kind: "listener",
        source: "useMessages",
        operation: "messagesSnapshot",
        phase: "unsubscribe",
        metadata: { hasChat: true },
      });
      unsubscribe();
    };
  }, [user?.uid, chatId]);

  const sendMessage = async (text: string) => {
    if (!user || !chatId) {
      const msg = "Conversa indisponível para envio";
      setError(msg);
      throw new Error(msg);
    }

    const messagesRef = collection(db, FIRESTORE_COLLECTIONS.CHATS, chatId, FIRESTORE_COLLECTIONS.MESSAGES);
    const messageRef = doc(messagesRef);
    const chatRef = doc(db, FIRESTORE_COLLECTIONS.CHATS, chatId);
    const batch = writeBatch(db);

    try {
      setError(null);
      auditFirestoreEvent({
        kind: "write",
        source: "useMessages",
        operation: "sendMessageBatch",
        phase: "start",
        metadata: { writesPlanned: 2 },
      });

      batch.set(messageRef, {
        text,
        userId: user.uid,
        userEmail: user.email ?? "",
        displayName: user.displayName ?? null,
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      });
      batch.set(
        chatRef,
        {
          lastMessage: text,
          lastMessageAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();

      auditFirestoreEvent({
        kind: "write",
        source: "useMessages",
        operation: "sendMessageBatch",
        phase: "success",
        metadata: { writesCommitted: 2 },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar mensagem";
      setError(msg);
      auditFirestoreEvent({
        kind: "write",
        source: "useMessages",
        operation: "sendMessageBatch",
        phase: "error",
        metadata: { writesPlanned: 2 },
      });
      throw err;
    }
  };

  const sendAudioMessage = async (blob: Blob, durationMs: number) => {
    if (!user || !chatId) {
      const msg = "Conversa indisponível para envio";
      setError(msg);
      throw new Error(msg);
    }

    const mimeType = blob.type || "audio/webm";
    const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const path = `chat-audio/${chatId}/${fileName}`;

    try {
      setError(null);
      auditFirestoreEvent({
        kind: "write",
        source: "useMessages",
        operation: "sendAudioMessage",
        phase: "start",
        metadata: { writesPlanned: 2 },
      });

      // 1) Sobe o áudio no Storage (não gera leitura no Firestore).
      const fileRef = storageRef(storage, path);
      await uploadBytes(fileRef, blob, { contentType: mimeType });
      const audioUrl = await getDownloadURL(fileRef);

      // 2) Cria o documento da mensagem e atualiza a conversa (mesmo batch do texto).
      const messagesRef = collection(db, FIRESTORE_COLLECTIONS.CHATS, chatId, FIRESTORE_COLLECTIONS.MESSAGES);
      const messageRef = doc(messagesRef);
      const chatRef = doc(db, FIRESTORE_COLLECTIONS.CHATS, chatId);
      const batch = writeBatch(db);

      batch.set(messageRef, {
        text: "",
        type: "audio",
        audioUrl,
        audioDurationMs: Math.round(durationMs),
        audioMimeType: mimeType,
        userId: user.uid,
        userEmail: user.email ?? "",
        displayName: user.displayName ?? null,
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      });
      batch.set(
        chatRef,
        {
          lastMessage: "🎤 Mensagem de voz",
          lastMessageAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();

      auditFirestoreEvent({
        kind: "write",
        source: "useMessages",
        operation: "sendAudioMessage",
        phase: "success",
        metadata: { writesCommitted: 2 },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar áudio";
      setError(msg);
      auditFirestoreEvent({
        kind: "write",
        source: "useMessages",
        operation: "sendAudioMessage",
        phase: "error",
        metadata: { writesPlanned: 2 },
      });
      throw err;
    }
  };

  return { messages, loading, error, sendMessage, sendAudioMessage };
}
