import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;
let googleAdminProvider: GoogleAuthProvider | null = null;

// Strictly in-memory OAuth access token (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let listenerInitialized = false;

export interface GoogleAccountSummary {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}

function ensureFirebaseAuth(): Auth {
  if (!appInstance) {
    const existing = getApps();
    appInstance = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  if (!googleProvider) {
    googleProvider = new GoogleAuthProvider();
    googleProvider.addScope(SHEETS_SCOPE);
    googleProvider.setCustomParameters({ prompt: 'select_account' });
  }
  if (!googleAdminProvider) {
    googleAdminProvider = new GoogleAuthProvider();
    googleAdminProvider.setCustomParameters({ prompt: 'select_account' });
  }
  if (!listenerInitialized) {
    listenerInitialized = true;
    onAuthStateChanged(authInstance, (user) => {
      if (!user) {
        cachedAccessToken = null;
      }
    });
  }
  return authInstance;
}

export function initGoogleAuth(
  onUserChange: (user: GoogleAccountSummary | null, hasToken: boolean) => void
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      cachedAccessToken = null;
      onUserChange(null, false);
      return;
    }
    onUserChange(
      {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email || 'Google Account',
        photoURL: user.photoURL || undefined,
      },
      Boolean(cachedAccessToken)
    );
  });
}

export function initGoogleAdminAuthListener(
  onSessionCandidate: (info: { user: GoogleAccountSummary; idToken: string } | null) => void
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (!user) {
      onSessionCandidate(null);
      return;
    }
    try {
      const idToken = await user.getIdToken();
      onSessionCandidate({
        user: {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email || 'Google Account',
          photoURL: user.photoURL || undefined,
        },
        idToken,
      });
    } catch {
      onSessionCandidate(null);
    }
  });
}

export function getSignedInGoogleUser(): GoogleAccountSummary | null {
  const auth = ensureFirebaseAuth();
  const user = auth.currentUser;
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Google Account',
    photoURL: user.photoURL || undefined,
  };
}

export async function getCurrentFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const auth = ensureFirebaseAuth();
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function googleAdminSignIn(): Promise<{
  user: GoogleAccountSummary;
  idToken: string;
}> {
  const auth = ensureFirebaseAuth();
  if (!googleAdminProvider) {
    googleAdminProvider = new GoogleAuthProvider();
    googleAdminProvider.setCustomParameters({ prompt: 'select_account' });
  }
  const result = await signInWithPopup(auth, googleAdminProvider);
  const idToken = await result.user.getIdToken(true);
  if (!idToken) {
    throw new Error('Google লগইন যাচাই টোকেন পাওয়া যায়নি।');
  }
  return {
    user: {
      uid: result.user.uid,
      email: result.user.email || '',
      displayName: result.user.displayName || result.user.email || 'Google Account',
      photoURL: result.user.photoURL || undefined,
    },
    idToken,
  };
}

export async function googleSignIn(): Promise<{
  user: GoogleAccountSummary;
  accessToken: string;
}> {
  const auth = ensureFirebaseAuth();
  if (!googleProvider) {
    googleProvider = new GoogleAuthProvider();
    googleProvider.addScope(SHEETS_SCOPE);
  }
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken || '';
  if (!token) {
    throw new Error('Google Sheets পারমিশন পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
  cachedAccessToken = token;
  return {
    user: {
      uid: result.user.uid,
      email: result.user.email || '',
      displayName: result.user.displayName || result.user.email || 'Google Account',
      photoURL: result.user.photoURL || undefined,
    },
    accessToken: token,
  };
}

export async function getGoogleAccessToken(): Promise<string> {
  if (cachedAccessToken) return cachedAccessToken;
  const { accessToken } = await googleSignIn();
  return accessToken;
}

export async function googleSignOut(): Promise<void> {
  const auth = ensureFirebaseAuth();
  cachedAccessToken = null;
  await signOut(auth);
}
