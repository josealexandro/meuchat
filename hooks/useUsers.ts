"use client";

import { useState, useEffect } from "react";
import { collection, documentId, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { FIRESTORE_COLLECTIONS } from "@/lib/constants";
import type { AppUser } from "@/types/user";

const IN_QUERY_BATCH_SIZE = 10;

function mapUserDoc(
  docSnap: { id: string; data: () => Record<string, unknown> },
  currentUserId: string
): AppUser | null {
  if (docSnap.id === currentUserId) return null;

  return {
    id: docSnap.id,
    email: String(docSnap.data().email ?? ""),
    displayName: (docSnap.data().displayName as string | null | undefined) ?? null,
    photoURL: (docSnap.data().photoURL as string | null | undefined) ?? null,
  };
}

export function useUsers(currentUserId: string | null, userIds: string[]) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const normalizedIds = Array.from(new Set(userIds.filter(Boolean))).sort();
  const normalizedIdsKey = normalizedIds.join("|");

  useEffect(() => {
    if (!currentUserId) {
      setUsers([]);
      setLoading(false);
      setError(null);
      return;
    }

    if (normalizedIds.length === 0) {
      setUsers([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const usersRef = collection(db, FIRESTORE_COLLECTIONS.USERS);
    const batches: string[][] = [];
    for (let i = 0; i < normalizedIds.length; i += IN_QUERY_BATCH_SIZE) {
      batches.push(normalizedIds.slice(i, i + IN_QUERY_BATCH_SIZE));
    }

    Promise.all(
      batches.map((batchIds) =>
        getDocs(query(usersRef, where(documentId(), "in", batchIds)))
      )
    )
      .then((snapshots) => {
        if (cancelled) return;
        const deduped = new Map<string, AppUser>();

        for (const snapshot of snapshots) {
          for (const docSnap of snapshot.docs) {
            const mapped = mapUserDoc(docSnap, currentUserId);
            if (mapped) deduped.set(mapped.id, mapped);
          }
        }

        const list = normalizedIds
          .map((id) => deduped.get(id))
          .filter((user): user is AppUser => Boolean(user));

        setUsers(list);
        setLoading(false);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setUsers([]);
        setLoading(false);
        const msg = err instanceof Error ? err.message : "Erro ao carregar usuários";
        setError(msg);
        console.error("[useUsers] getDocs failed:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserId, normalizedIdsKey]);

  const lookupByEmail = async (email: string): Promise<AppUser | null> => {
    if (!currentUserId) return null;

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return null;

    const usersRef = collection(db, FIRESTORE_COLLECTIONS.USERS);
    const snapshot = await getDocs(
      query(usersRef, where("email", "==", normalizedEmail), limit(1))
    );

    const docSnap = snapshot.docs[0];
    if (!docSnap) return null;
    return mapUserDoc(docSnap, currentUserId);
  };

  return { users, loading, error, lookupByEmail };
}
