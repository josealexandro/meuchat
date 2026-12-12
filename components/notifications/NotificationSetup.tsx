"use client";

import { useEffect } from "react";
import { getFCMToken } from "@/lib/firebase-messaging";
import { auditFirestoreEvent } from "@/lib/firestore-audit";
import { syncNotificationToken } from "@/lib/notification-token-sync";
import { useAuth } from "@/providers/AuthProvider";

/**
 * Syncs FCM token to Firestore when user is logged in and permission is granted.
 * Handles token refresh (e.g. after reinstall). Permission is requested via NotificationPrompt.
 */
export function NotificationSetup() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    let cancelled = false;
    getFCMToken().then(async (result) => {
      if (cancelled || !result.ok) return;
      try {
        await syncNotificationToken(user.uid, result.token, "NotificationSetup");
      } catch (error) {
        auditFirestoreEvent({
          kind: "write",
          source: "NotificationSetup",
          operation: "syncNotificationToken",
          phase: "error",
          metadata: { hasPermission: true },
        });
        console.error("[NotificationSetup] Falha ao sincronizar token:", error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  return null;
}
