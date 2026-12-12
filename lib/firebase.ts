import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, initializeFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

function initializeFirebase(): FirebaseApp {
  if (getApps().length === 0) {
    return initializeApp(firebaseConfig);
  }
  return getApps()[0] as FirebaseApp;
}

const app = initializeFirebase();

function initializeDb(app: FirebaseApp): Firestore {
  // Desktop browsers and some networks/proxies can keep Firestore writes in a
  // pending state. Auto-detect long polling is more resilient for web apps.
  if (typeof window === "undefined") {
    return getFirestore(app);
  }

  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    return getFirestore(app);
  }
}

if (
  typeof window !== "undefined" &&
  process.env.NODE_ENV === "development" &&
  !process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
) {
  console.warn(
    "[Firebase] NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is missing. Profile photo uploads will fail until you set it (Project settings → General → Your apps)."
  );
}

export const auth: Auth = getAuth(app);
export const db: Firestore = initializeDb(app);
export const storage: FirebaseStorage = getStorage(app);
export default app;
