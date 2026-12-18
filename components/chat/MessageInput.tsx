"use client";

import { useState, useCallback, useRef, useEffect, FormEvent, KeyboardEvent } from "react";

interface MessageInputProps {
  onSend: (text: string) => Promise<void>;
  onSendAudio: (blob: Blob, durationMs: number) => Promise<void>;
  disabled?: boolean;
}

const MAX_RECORD_MS = 60_000;

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function MessageInput({ onSend, onSendAudio, disabled }: MessageInputProps) {
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [sendingAudio, setSendingAudio] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef(0);
  const discardRef = useRef(false);
  const onSendAudioRef = useRef(onSendAudio);

  useEffect(() => {
    onSendAudioRef.current = onSendAudio;
  }, [onSendAudio]);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      discardRef.current = true;
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          /* ignora */
        }
      }
      cleanupStream();
    },
    [cleanupStream]
  );

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      const trimmed = text.trim();
      if (!trimmed || disabled) return;

      // Clear the field immediately so a slow Firestore ack does not block
      // the next message. Restore the text only if the send fails and the user
      // has not typed anything new yet.
      setText("");
      try {
        await onSend(trimmed);
      } catch (err) {
        setText((current: string) => (current.trim() ? current : trimmed));
        throw err;
      }
    },
    [text, disabled, onSend]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e as unknown as FormEvent);
    }
  };

  const startRecording = useCallback(async () => {
    if (disabled || recording || sendingAudio) return;
    setRecError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setRecError("Gravação de áudio não é suportada neste navegador.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      chunksRef.current = [];
      discardRef.current = false;
      startedAtRef.current = Date.now();

      rec.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      rec.onstop = async () => {
        const durationMs = Date.now() - startedAtRef.current;
        const actualMime = rec.mimeType || mimeType || "audio/webm";
        const chunks = chunksRef.current.slice();
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupStream();
        setRecording(false);
        setElapsed(0);

        if (discardRef.current) {
          discardRef.current = false;
          return;
        }
        // Áudio muito curto (toque acidental) é descartado.
        if (chunks.length === 0 || durationMs < 500) return;

        const blob = new Blob(chunks, { type: actualMime });
        setSendingAudio(true);
        try {
          await onSendAudioRef.current(blob, durationMs);
        } catch (err) {
          console.error("Erro ao enviar áudio:", err);
          setRecError("Falha ao enviar o áudio. Tente novamente.");
        } finally {
          setSendingAudio(false);
        }
      };

      rec.start();
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => {
        const diff = Date.now() - startedAtRef.current;
        setElapsed(Math.floor(diff / 1000));
        if (diff >= MAX_RECORD_MS && rec.state !== "inactive") {
          discardRef.current = false;
          rec.stop();
        }
      }, 250);
    } catch (err) {
      console.error("Erro ao acessar o microfone:", err);
      cleanupStream();
      setRecording(false);
      setRecError("Não foi possível acessar o microfone.");
    }
  }, [disabled, recording, sendingAudio, cleanupStream]);

  const stopAndSend = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      discardRef.current = false;
      rec.stop();
    }
  }, []);

  const cancelRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    discardRef.current = true;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    } else {
      cleanupStream();
      setRecording(false);
      setElapsed(0);
    }
  }, [cleanupStream]);

  const wrapperClass =
    "p-3 sm:p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/20 bg-primary-900/80 backdrop-blur";

  if (recording) {
    return (
      <div className={wrapperClass}>
        <div className="flex gap-2 items-center">
          <button
            type="button"
            onClick={cancelRecording}
            aria-label="Cancelar gravação"
            className="shrink-0 h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center touch-manipulation"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
          <div className="flex-1 flex items-center gap-2 rounded-xl border border-white/30 bg-primary-900/50 px-3 py-2.5 min-h-[44px]">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-white tabular-nums text-sm">{formatElapsed(elapsed)}</span>
            <span className="text-white/50 text-sm">Gravando…</span>
          </div>
          <button
            type="button"
            onClick={stopAndSend}
            aria-label="Enviar áudio"
            className="shrink-0 h-[44px] min-w-[44px] px-4 rounded-xl bg-accent-500 hover:bg-accent-600 active:bg-accent-600 text-white flex items-center justify-center touch-manipulation"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={wrapperClass}>
      {recError && <p className="text-xs text-red-200 mb-2">{recError}</p>}
      <div className="flex gap-2 items-end">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Digite sua mensagem..."
          rows={1}
          maxLength={2000}
          disabled={disabled}
          className="flex-1 resize-none rounded-xl border border-white/30 bg-primary-900/50 px-3 py-2.5 sm:px-4 sm:py-3 text-base sm:text-[15px] text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-accent-500 focus:border-transparent disabled:opacity-50 min-h-[44px] max-h-32 touch-manipulation"
        />
        {text.trim() ? (
          <button
            type="submit"
            disabled={disabled}
            className="shrink-0 h-[44px] min-w-[44px] px-4 rounded-xl bg-accent-500 hover:bg-accent-600 active:bg-accent-600 text-white font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2 focus:ring-offset-primary-900 touch-manipulation"
          >
            Enviar
          </button>
        ) : (
          <button
            type="button"
            onClick={startRecording}
            disabled={disabled || sendingAudio}
            aria-label="Gravar mensagem de voz"
            className="shrink-0 h-[44px] min-w-[44px] rounded-xl bg-accent-500 hover:bg-accent-600 active:bg-accent-600 text-white flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-accent-500 focus:ring-offset-2 focus:ring-offset-primary-900 touch-manipulation"
          >
            {sendingAudio ? (
              <svg className="animate-spin" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
            )}
          </button>
        )}
      </div>
    </form>
  );
}
