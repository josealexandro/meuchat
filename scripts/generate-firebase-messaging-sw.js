/**
 * Generates public/firebase-messaging-sw.js with Firebase config.
 * Run before build so the service worker has the correct config.
 *
 * Produção: /sw.js (Workbox) carrega este arquivo com importScripts.
 * Não registre os dois com escopo /. O navegador só mantém um worker por escopo.
 * Desenvolvimento: o PWA fica desligado e a página registra este arquivo sozinho.
 */
const fs = require("fs");
const path = require("path");

const env = process.env;
const hasConfig = env.NEXT_PUBLIC_FIREBASE_API_KEY && env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const config = hasConfig
  ? {
      apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
    }
  : null;

if (!config) {
  console.log("Skipping firebase-messaging-sw.js (missing Firebase config)");
  process.exit(0);
}

const content = `// Generated - do not edit. Config from env at build time.
importScripts("https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js");

firebase.initializeApp(${JSON.stringify(config)});
const messaging = firebase.messaging();

// Contagem de mensagens não lidas por conversa (para agrupar como o WhatsApp).
const PUSH_DB = "meuchat-push";
const PUSH_STORE = "unread";

function openPushDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PUSH_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PUSH_STORE)) db.createObjectStore(PUSH_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function bumpUnread(key) {
  return openPushDb().then((db) => new Promise((resolve, reject) => {
    const store = db.transaction(PUSH_STORE, "readwrite").objectStore(PUSH_STORE);
    const getReq = store.get(key);
    getReq.onsuccess = () => {
      const next = (getReq.result || 0) + 1;
      store.put(next, key);
      resolve(next);
    };
    getReq.onerror = () => reject(getReq.error);
  }));
}

function clearUnread(key) {
  return openPushDb().then((db) => new Promise((resolve) => {
    const tx = db.transaction(PUSH_STORE, "readwrite");
    const store = tx.objectStore(PUSH_STORE);
    if (key) store.delete(key);
    else store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  }));
}

function totalUnread() {
  return openPushDb().then((db) => new Promise((resolve) => {
    const req = db.transaction(PUSH_STORE, "readonly").objectStore(PUSH_STORE).getAll();
    req.onsuccess = () => resolve((req.result || []).reduce((sum, value) => sum + (value || 0), 0));
    req.onerror = () => resolve(0);
  }));
}

function updateBadge() {
  if (!self.navigator || !self.navigator.setAppBadge) return Promise.resolve();
  return totalUnread().then((total) => {
    if (total > 0) return self.navigator.setAppBadge(total);
    return self.navigator.clearAppBadge();
  }).catch(() => {});
}

function showChatNotification(title, body, chatId, key) {
  self.registration.showNotification(title, {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "chat-" + key,
    renotify: true,
    data: { chatId },
  });
}

messaging.onBackgroundMessage((payload) => {
  const d = payload.data || {};
  const title = d.title || "meuchat";
  const body = d.body || "Nova mensagem";
  const chatId = d.chatId || "";
  const key = chatId || "geral";

  bumpUnread(key)
    .then((count) => {
      showChatNotification(title, count > 1 ? count + " novas mensagens" : body, chatId, key);
      return updateBadge();
    })
    .catch(() => showChatNotification(title, body, chatId, key));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const chatId = data.chatId || "";
  const path = chatId ? "/chat?chat=" + encodeURIComponent(chatId) : "/chat";
  const url = new URL(path, self.location.origin).href;

  event.waitUntil(
    clearUnread(chatId || "geral")
      .then(() => updateBadge())
      .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(url);
        }
      })
  );
});
`;

const outPath = path.join(__dirname, "..", "public", "firebase-messaging-sw.js");
fs.writeFileSync(outPath, content);
console.log("Generated firebase-messaging-sw.js");