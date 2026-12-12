"use client";

import { useEffect } from "react";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { FIRESTORE_COLLECTIONS } from "@/lib/constants";
import { auditFirestoreEvent } from "@/lib/firestore-audit";
import { useAuth } from "@/providers/AuthProvider";

function getSyncCacheKey(userId: string) {
  return `meuchat-user-sync:${userId}`;
}

/**
 * Syncs the current user to the users collection on login.
 * This ensures all app users appear in the contacts list.
 */
export function UserSync() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    if (typeof window === "undefined") return;

    const payload = {
      email: user.email ?? "",
      emailLower: (user.email ?? "").toLowerCase(),
      displayName: user.displayName ?? null,
      photoURL: user.photoURL ?? null,
    };
    const signature = JSON.stringify(payload);
    const cacheKey = getSyncCacheKey(user.uid);
    const previousSignature = localStorage.getItem(cacheKey);

    if (previousSignature === signature) {
      auditFirestoreEvent({
        kind: "write",
        source: "UserSync",
        operation: "syncUserProfile",
        phase: "skip",
        metadata: { reason: "unchanged-profile" },
      });
      return;
    }

    const userRef = doc(db, FIRESTORE_COLLECTIONS.USERS, user.uid);
    auditFirestoreEvent({
      kind: "write",
      source: "UserSync",
      operation: "syncUserProfile",
      phase: "start",
      metadata: { hadCachedProfile: Boolean(previousSignature) },
    });

    localStorage.setItem(cacheKey, signature);

    setDoc(
      userRef,
      {
        ...payload,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
      .then(() => {
        auditFirestoreEvent({
          kind: "write",
          source: "UserSync",
          operation: "syncUserProfile",
          phase: "success",
          metadata: { changedFields: Object.keys(payload).length },
        });
      })
      .catch((error) => {
        if (previousSignature) {
          localStorage.setItem(cacheKey, previousSignature);
        } else {
          localStorage.removeItem(cacheKey);
        }
        auditFirestoreEvent({
          kind: "write",
          source: "UserSync",
          operation: "syncUserProfile",
          phase: "error",
          metadata: { hadCachedProfile: Boolean(previousSignature) },
        });
        console.error("[UserSync] Falha ao sincronizar usuário:", error);
      });
  }, [user?.uid, user?.email, user?.displayName, user?.photoURL]);

  return null;
}
