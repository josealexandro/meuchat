"use client";

import { useEffect, useRef, useState } from "react";

interface AudioMessageProps {
  src: string;
  durationMs?: number;
  isOwn: boolean;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function AudioMessage({ src, durationMs, isOwn }: AudioMessageProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [totalMs, setTotalMs] = useState(durationMs ?? 0);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onTimeUpdate = () => setCurrentMs(el.currentTime * 1000);
    const onLoadedMetadata = () => {
      if (el.duration && Number.isFinite(el.duration)) setTotalMs(el.duration * 1000);
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentMs(0);
      el.currentTime = 0;
    };

    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("ended", onEnded);
    };
  }, []);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const effectiveTotal = totalMs > 0 ? totalMs : durationMs ?? 0;
  const progress = effectiveTotal > 0 ? Math.min(1, currentMs / effectiveTotal) : 0;
  const shownMs = playing || currentMs > 0 ? currentMs : effectiveTotal;

  return (
    <div className="flex items-center gap-2.5 min-w-[170px] py-0.5">
      <audio ref={audioRef} src={src} preload="none" />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pausar áudio" : "Reproduzir áudio"}
        className="shrink-0 w-9 h-9 rounded-full bg-white/25 hover:bg-white/35 flex items-center justify-center touch-manipulation"
      >
        {playing ? (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
          </svg>
        )}
      </button>
      <div className="flex-1 flex items-center gap-2">
        <div className={`relative h-1.5 flex-1 rounded-full overflow-hidden ${isOwn ? "bg-white/30" : "bg-white/20"}`}>
          <div className="absolute inset-y-0 left-0 bg-white rounded-full" style={{ width: `${progress * 100}%` }} />
        </div>
        <span className="text-[11px] tabular-nums opacity-90">{formatDuration(shownMs)}</span>
      </div>
    </div>
  );
}
