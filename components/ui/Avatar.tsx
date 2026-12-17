"use client";

function getInitials(displayName: string | null, email: string): string {
  if (displayName?.trim()) {
    const parts = displayName.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return displayName.slice(0, 2).toUpperCase();
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return "?";
}

// Paleta de tiles coloridos (estilo do print). A cor é escolhida de forma
// determinística pelo nome/id para o mesmo contato ter sempre a mesma cor.
const TILE_COLORS = [
  { bg: "#2a2350", fg: "#c4b5fd" },
  { bg: "#16342b", fg: "#6ee7b7" },
  { bg: "#3a2230", fg: "#f9a8d4" },
  { bg: "#1b2b45", fg: "#93c5fd" },
  { bg: "#3a3020", fg: "#fcd34d" },
  { bg: "#12333a", fg: "#5eead4" },
  { bg: "#302451", fg: "#d8b4fe" },
  { bg: "#3a2620", fg: "#fdba74" },
];

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function avatarTileColor(seed: string) {
  return TILE_COLORS[hashSeed(seed) % TILE_COLORS.length];
}

interface AvatarProps {
  photoURL: string | null;
  displayName?: string | null;
  email?: string;
  size?: "sm" | "md" | "lg" | "xl";
  variant?: "circle" | "tile";
  /** Semente da cor do tile (padrão: nome/e-mail). */
  seed?: string;
  className?: string;
}

const sizeClasses = {
  sm: "w-8 h-8 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-20 h-20 text-2xl",
  xl: "w-24 h-24 text-3xl",
};

const tileSizeClasses = {
  sm: "w-11 h-11 text-base",
  md: "w-12 h-12 text-lg",
  lg: "w-20 h-20 text-2xl",
  xl: "w-24 h-24 text-3xl",
};

export function Avatar({
  photoURL,
  displayName = null,
  email = "",
  size = "md",
  variant = "circle",
  seed,
  className = "",
}: AvatarProps) {
  const initials = getInitials(displayName ?? null, email);

  if (variant === "tile") {
    const { bg, fg } = avatarTileColor(seed ?? displayName ?? email ?? initials);
    return (
      <div
        className={`rounded-2xl flex items-center justify-center font-semibold overflow-hidden shrink-0 ${tileSizeClasses[size]} ${className}`}
        style={{ backgroundColor: bg, color: fg }}
        aria-hidden
      >
        {photoURL ? (
          <img src={photoURL} alt="" className="w-full h-full object-cover" />
        ) : (
          initials
        )}
      </div>
    );
  }

  const sizeClass = sizeClasses[size];

  if (photoURL) {
    return (
      <img
        src={photoURL}
        alt=""
        className={`rounded-full object-cover shrink-0 ${sizeClass} ${className}`}
      />
    );
  }

  return (
    <div
      className={`rounded-full bg-white/20 flex items-center justify-center font-medium text-white shrink-0 ${sizeClass} ${className}`}
      aria-hidden
    >
      {initials}
    </div>
  );
}
