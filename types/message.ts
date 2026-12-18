import type { Timestamp } from "firebase/firestore";

export type MessageType = "text" | "audio";

export interface Message {
  id: string;
  text: string;
  /** Tipo da mensagem. Ausente = "text" (mensagens antigas continuam válidas). */
  type?: MessageType;
  /** URL do áudio no Firebase Storage (quando type === "audio"). */
  audioUrl?: string;
  audioDurationMs?: number;
  audioMimeType?: string;
  userId: string;
  userEmail: string;
  displayName?: string;
  createdAt?: Timestamp | null;
  createdAtMs?: number;
}
