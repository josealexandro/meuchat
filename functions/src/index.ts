import * as functions from "firebase-functions";
import * as admin from "firebase-admin";

admin.initializeApp();
const db = admin.firestore();

function collectRecipientTokens(userData: FirebaseFirestore.DocumentData | undefined): string[] {
  const tokens = new Set<string>();

  const primaryToken = userData?.fcmToken;
  if (typeof primaryToken === "string" && primaryToken) {
    tokens.add(primaryToken);
  }

  const tokensByDevice = userData?.fcmTokensByDevice;
  if (tokensByDevice && typeof tokensByDevice === "object") {
    for (const value of Object.values(tokensByDevice)) {
      const token = (value as { token?: unknown })?.token;
      if (typeof token === "string" && token) {
        tokens.add(token);
      }
    }
  }

  return Array.from(tokens);
}

/**
 * Sends a push notification to the recipient when a new message is created.
 * Triggered when a document is created in chats/{chatId}/messages/{messageId}
 */
export const onNewMessage = functions.firestore
  .document("chats/{chatId}/messages/{messageId}")
  .onCreate(async (snap, context) => {
    try {
      const { chatId } = context.params;
      const message = snap.data();
      const senderId = message.userId as string;
      const text = (message.text as string) || "";
      const senderName = (message.displayName as string) || (message.userEmail as string) || "Alguém";

      const chatSnap = await db.collection("chats").doc(chatId).get();
      if (!chatSnap.exists) {
        functions.logger.warn("Chat not found", { chatId });
        return;
      }

      const participants = chatSnap.data()?.participants as string[] | undefined;
      if (!participants?.length) {
        functions.logger.warn("No participants", { chatId });
        return;
      }

      const recipientId = participants.find((p: string) => p !== senderId);
      if (!recipientId) {
        functions.logger.warn("Recipient not found", { chatId, senderId });
        return;
      }

      const userSnap = await db.collection("users").doc(recipientId).get();
      const tokens = collectRecipientTokens(userSnap.data());
      if (tokens.length === 0) {
        functions.logger.info("Recipient has no fcmToken", { recipientId });
        return;
      }

      const isAudio = message.type === "audio";
      const body = isAudio
        ? "🎤 Mensagem de voz"
        : text.length > 100
        ? text.slice(0, 97) + "..."
        : text;
      // Só `data`. O worker chama showNotification em onBackgroundMessage.
      // `webpush.notification` faz o SDK exibir sozinho (e ignora o handler),
      // e ícone relativo nesse campo é rejeitado pelo FCM.
      const messagePayload = {
        data: {
          title: senderName,
          body,
          chatId,
          senderId,
          type: "message",
        },
        webpush: {
          headers: {
            Urgency: "high",
          },
        },
      };

      if (tokens.length === 1) {
        await admin.messaging().send({
          token: tokens[0],
          ...messagePayload,
        });
      } else {
        await admin.messaging().sendEachForMulticast({
          tokens,
          ...messagePayload,
        });
      }

      functions.logger.info("Push sent", { recipientId, chatId, tokenCount: tokens.length });
    } catch (err) {
      functions.logger.error("onNewMessage failed", err);
      throw err;
    }
  });
