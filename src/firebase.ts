/// <reference types="vite/client" />
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

// Optional eager glob import: works both when firebase-applet-config.json is present
// (e.g., AI Studio workspace) and when omitted/empty (e.g., cloned from GitHub for local-only play).
const configModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '../firebase-applet-config.json',
  { eager: true }
);
const firstModule = Object.values(configModules)[0] as
  | { default?: FirebaseAppletConfig }
  | undefined;
const loadedConfig: FirebaseAppletConfig | undefined = firstModule?.default;

const hasValidFirebaseConfig = Boolean(
  loadedConfig &&
    typeof loadedConfig.apiKey === 'string' &&
    loadedConfig.apiKey.trim().length > 0 &&
    typeof loadedConfig.projectId === 'string' &&
    loadedConfig.projectId.trim().length > 0 &&
    loadedConfig.projectId !== 'remixed-project-id'
);

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;

if (hasValidFirebaseConfig && loadedConfig) {
  try {
    app = initializeApp(loadedConfig);
    dbInstance = loadedConfig.firestoreDatabaseId
      ? getFirestore(app, loadedConfig.firestoreDatabaseId)
      : getFirestore(app);
    authInstance = getAuth(app);
  } catch (err) {
    console.warn('[Firebase] Optional Firebase init skipped; falling back to local browser saves:', err);
    app = null;
    dbInstance = null;
    authInstance = null;
  }
}

export const isFirebaseEnabled: boolean = Boolean(app && dbInstance);
export const db: Firestore | null = dbInstance;
export const auth: Auth | null = authInstance;
