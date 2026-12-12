"use client";

import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { FIRESTORE_COLLECTIONS } from "@/lib/constants";
import { auditFirestoreEvent } from "@/lib/firestore-audit";

const DEVICE_ID_KEY = "meuchat-device-id";

function createDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `device-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getDeviceId(): string {
  const existing = localStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;

  const created = createDeviceId();
  localStorage.setItem(DEVICE_ID_KEY, created);
  return created;
}

function getTokenCacheKey(userId: string, deviceId: string) {
  return `meuchat-fcm-token:${userId}:${deviceId}`;
}

export async function syncNotificationToken(
  userId: string,
  token: string,
  source: "NotificationPrompt" | "NotificationSetup"
) {
  const deviceId = getDeviceId();
  const cacheKey = getTokenCacheKey(userId, deviceId);
  const previousToken = localStorage.getItem(cacheKey);

  if (previousToken === token) {
    auditFirestoreEvent({
      kind: "write",
      source,
      operation: "syncNotificationToken",
      phase: "skip",
      metadata: { reason: "unchanged-token", hasCachedToken: true },
    });
    return { updated: false, deviceId };
  }

  auditFirestoreEvent({
    kind: "write",
    source,
    operation: "syncNotificationToken",
    phase: "start",
    metadata: { hadPreviousToken: Boolean(previousToken) },
  });

  localStorage.setItem(cacheKey, token);
  const userRef = doc(db, FIRESTORE_COLLECTIONS.USERS, userId);
  try {
    await setDoc(
      userRef,
      {
        fcmToken: token,
        fcmTokenUpdatedAt: serverTimestamp(),
        fcmTokensByDevice: {
          [deviceId]: {
            token,
            updatedAt: serverTimestamp(),
          },
        },
      },
      { merge: true }
    );

    auditFirestoreEvent({
      kind: "write",
      source,
      operation: "syncNotificationToken",
      phase: "success",
      metadata: { deviceScoped: true },
    });

    return { updated: true, deviceId };
  } catch (error) {
    if (previousToken) {
      localStorage.setItem(cacheKey, previousToken);
    } else {
      localStorage.removeItem(cacheKey);
    }

    auditFirestoreEvent({
      kind: "write",
      source,
      operation: "syncNotificationToken",
      phase: "error",
      metadata: { hadPreviousToken: Boolean(previousToken) },
    });

    throw error;
  }
}
