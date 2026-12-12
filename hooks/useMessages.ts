"use client";

import { useState, useEffect } from "react";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  serverTimestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { FIRESTORE_COLLECTIONS } from "@/lib/constants";
import type { Message } from "@/types/message";
import type { User } from "firebase/auth";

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
    const q = query(messagesRef, orderBy("createdAt", "asc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot: QuerySnapshot<DocumentData>) => {
        const msgs: Message[] = snapshot.docs.map((messageDoc: QueryDocumentSnapshot<DocumentData>) => ({
          id: messageDoc.id,
          ...messageDoc.data(),
        })) as Message[];
        setMessages(msgs);
        setLoading(false);
        setError(null);
      },
      (err: Error) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, chatId]);

  const sendMessage = async (text: string) => {
    if (!user || !chatId) {
      const msg = "Conversa indisponível para envio";
      setError(msg);
      throw new Error(msg);
    }

    const messagesRef = collection(
      db,
      FIRESTORE_COLLECTIONS.CHATS,
      chatId,
      FIRESTORE_COLLECTIONS.MESSAGES
    );
    try {
      setError(null);
      await addDoc(messagesRef, {
        text,
        userId: user.uid,
        userEmail: user.email ?? "",
        displayName: user.displayName ?? null,
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao enviar mensagem";
      setError(msg);
      throw err;
    }
  };

  return { messages, loading, error, sendMessage };
}
