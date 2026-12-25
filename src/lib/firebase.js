// Firebase Authentication only. Fill the VITE_FIREBASE_* values in frontend/.env.local
// to switch it on; the SDK is loaded lazily and never bundled into the first paint.

export function firebaseConfig(env = import.meta.env ?? {}) {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
  if (!config.apiKey || !config.projectId || !config.appId) return null;
  return Object.fromEntries(Object.entries(config).filter(([, value]) => Boolean(value)));
}

export function isFirebaseConfigured() {
  return firebaseConfig() !== null;
}

let pending = null;

export async function getFirebase() {
  const config = firebaseConfig();
  if (!config) return null;
  if (!pending) {
    pending = (async () => {
      const [appModule, authModule] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
      const app = appModule.getApps().length > 0 ? appModule.getApp() : appModule.initializeApp(config);
      return {
        app,
        auth: authModule.getAuth(app),
        authModule,
      };
    })().catch((error) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}
