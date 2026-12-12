"use client";

type AuditKind = "write" | "listener";
type AuditPhase =
  | "start"
  | "success"
  | "skip"
  | "error"
  | "subscribe"
  | "unsubscribe";

type AuditValue = string | number | boolean | null | undefined;

interface AuditEvent {
  kind: AuditKind;
  source: string;
  operation: string;
  phase: AuditPhase;
  metadata?: Record<string, AuditValue>;
}

interface AuditRegistry {
  counts: Record<string, number>;
}

declare global {
  interface Window {
    __meuchatFirestoreAudit?: AuditRegistry;
  }
}

function getRegistry(): AuditRegistry | null {
  if (typeof window === "undefined") return null;
  if (!window.__meuchatFirestoreAudit) {
    window.__meuchatFirestoreAudit = { counts: {} };
  }
  return window.__meuchatFirestoreAudit;
}

function sanitizeMetadata(
  metadata?: Record<string, AuditValue>
): Record<string, AuditValue> | undefined {
  if (!metadata) return undefined;

  const sanitized: Record<string, AuditValue> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (typeof value === "string") {
      sanitized[key] = value.length > 80 ? `${value.slice(0, 77)}...` : value;
      continue;
    }
    sanitized[key] = value;
  }
  return sanitized;
}

export function auditFirestoreEvent(event: AuditEvent) {
  if (typeof window === "undefined") return;

  const registry = getRegistry();
  const counterKey = `${event.kind}:${event.source}:${event.operation}:${event.phase}`;
  const count = registry ? (registry.counts[counterKey] ?? 0) + 1 : 1;

  if (registry) {
    registry.counts[counterKey] = count;
  }

  console.info("[FirestoreAudit]", {
    ts: new Date().toISOString(),
    count,
    kind: event.kind,
    source: event.source,
    operation: event.operation,
    phase: event.phase,
    metadata: sanitizeMetadata(event.metadata),
  });
}
