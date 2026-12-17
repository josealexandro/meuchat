import app from "@/lib/firebase";

const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

export type FCMTokenResult = { ok: true; token: string } | { ok: false; error: string };

const PWA_WORKER = /\/sw\.js(?:\?|$)/;

function workerScript(registration: ServiceWorkerRegistration): string {
  return (
    registration.active?.scriptURL ||
    registration.waiting?.scriptURL ||
    registration.installing?.scriptURL ||
    ""
  );
}

async function findPwaRegistration(): Promise<ServiceWorkerRegistration | null> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  return registrations.find((registration) => PWA_WORKER.test(workerScript(registration))) ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntilActive(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  const incoming = registration.installing || registration.waiting;
  if (!incoming || incoming.state === "activated" || incoming.state === "redundant") return registration;

  await Promise.race([
    new Promise<void>((resolve) => {
      const onChange = () => {
        if (incoming.state === "activated" || incoming.state === "redundant") {
          incoming.removeEventListener("statechange", onChange);
          resolve();
        }
      };
      incoming.addEventListener("statechange", onChange);
    }),
    sleep(5000),
  ]);

  return (await findPwaRegistration()) ?? registration;
}

/**
 * Produção: um único worker (/sw.js) faz cache e push. O Firebase entra via
 * importScripts, então registrar firebase-messaging-sw.js de novo substituiria
 * o Workbox no mesmo escopo.
 * Desenvolvimento: o plugin PWA fica desligado e o worker do FCM é registrado sozinho.
 */
async function ensureMessagingServiceWorker(): Promise<ServiceWorkerRegistration> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service Worker não suportado");
  }

  if (process.env.NODE_ENV !== "production") {
    return navigator.serviceWorker.register("/firebase-messaging-sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
  }

  const started = Date.now();
  while (Date.now() - started < 10000) {
    const registration = await findPwaRegistration();
    if (registration) {
      try {
        await registration.update();
      } catch {
        // O worker atual continua válido se o update falhar (offline, por exemplo).
      }
      return waitUntilActive(registration);
    }
    await sleep(200);
  }

  throw new Error(
    "O service worker do app ainda não está ativo. Recarregue a página e ative as notificações de novo."
  );
}

export async function getFCMToken(): Promise<FCMTokenResult> {
  if (typeof window === "undefined") return { ok: false, error: "Ambiente não suportado" };
  if (!vapidKey) return { ok: false, error: "VAPID key não configurada" };
  if (!("Notification" in window)) return { ok: false, error: "Notificações não suportadas" };
  if (!("serviceWorker" in navigator)) return { ok: false, error: "Service Worker não suportado" };

  try {
    const { getMessaging, getToken } = await import("firebase/messaging");
    const messaging = getMessaging(app);
    const serviceWorkerRegistration = await ensureMessagingServiceWorker();
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration });
    return token ? { ok: true, token } : { ok: false, error: "Token não retornado" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("404") || msg.includes("failed-service-worker-registration")) {
      return { ok: false, error: "Arquivo firebase-messaging-sw.js não encontrado (404). Verifique o deploy." };
    }
    if (msg.includes("applicationServerKey") || msg.includes("not valid")) {
      return { ok: false, error: "Chave VAPID inválida. Firebase Console → Configurações → Cloud Messaging → Web Push → gere novamente e atualize na Vercel." };
    }
    return { ok: false, error: msg };
  }
}
