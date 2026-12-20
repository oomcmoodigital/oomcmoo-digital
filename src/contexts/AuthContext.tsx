import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  auth,
  db,
  onAuthStateChanged,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { type User as FirebaseUser } from 'firebase/auth';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: 'user' | 'admin';
  bio?: string;
  age?: number;
  gender?: string;
  interests?: string[];
  location?: string;
  walletAddress?: string;
  walletProvider?: string;
  walletNetwork?: 'evm' | 'solana' | 'stellar';
  megaFolderUrl?: string;
  suspended?: boolean;
  suspendedReason?: string;
}

interface AuthContextType {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('client is offline') || msg.includes('unavailable');
}

function buildPublicProfilePayload(p: UserProfile) {
  const pub: Record<string, unknown> = {
    uid: p.uid,
    displayName: (p.displayName || 'Anonymous').slice(0, 100),
    isPublic: true,
    updatedAt: serverTimestamp(),
  };
  if (
    typeof p.photoURL === 'string' &&
    p.photoURL.length <= 450000 &&
    (p.photoURL === '' ||
      /^https:\/\//i.test(p.photoURL) ||
      /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photoURL))
  ) {
    pub.photoURL = p.photoURL;
  }
  if (typeof p.bio === 'string') pub.bio = p.bio.slice(0, 1000);
  if (typeof p.location === 'string') pub.location = p.location.slice(0, 120);
  if (Array.isArray(p.interests)) {
    pub.interests = p.interests
      .filter((i): i is string => typeof i === 'string')
      .slice(0, 30)
      .map((i) => i.slice(0, 60));
  }
  if (typeof p.walletAddress === 'string') pub.walletAddress = p.walletAddress.slice(0, 128);
  if (typeof p.walletProvider === 'string') pub.walletProvider = p.walletProvider.slice(0, 40);
  if (p.walletNetwork === 'evm' || p.walletNetwork === 'solana' || p.walletNetwork === 'stellar') {
    pub.walletNetwork = p.walletNetwork;
  }
  if (
    typeof p.megaFolderUrl === 'string' &&
    p.megaFolderUrl.length <= 500 &&
    (p.megaFolderUrl === '' || p.megaFolderUrl.startsWith('https://'))
  ) {
    pub.megaFolderUrl = p.megaFolderUrl;
  }
  return pub;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);

      if (!currentUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      const fallbackProfile: UserProfile = {
        uid: currentUser.uid,
        displayName: (currentUser.displayName || 'Anonymous').slice(0, 100),
        email: currentUser.email || '',
        photoURL: currentUser.photoURL || '',
        role: 'user',
      };

      const path = `users/${currentUser.uid}`;
      const docRef = doc(db, 'users', currentUser.uid);
      const publicRef = doc(db, 'publicProfiles', currentUser.uid);

      const loadProfile = async (attempt = 0): Promise<void> => {
        try {
          const docSnap = await getDoc(docRef);
          if (!active) return;

          let activeProf: UserProfile;
          if (docSnap.exists()) {
            activeProf = docSnap.data() as UserProfile;
            setProfile(activeProf);
          } else {
            await setDoc(docRef, {
              ...fallbackProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            activeProf = fallbackProfile;
            if (active) setProfile(activeProf);
          }

          // Sync non-PII public profile card (excludes email, role, age, gender)
          let pubOp: OperationType = OperationType.GET;
          try {
            const pubSnap = await getDoc(publicRef);
            if (!pubSnap.exists()) {
              pubOp = OperationType.CREATE;
              await setDoc(publicRef, buildPublicProfilePayload(activeProf));
            }
          } catch (pubErr) {
            console.error(
              'Public profile sync error:',
              JSON.stringify(
                buildFirestoreErrorInfo(pubErr, pubOp, `publicProfiles/${currentUser.uid}`)
              )
            );
          }
        } catch (error) {
          if (!active) return;
          if (isOfflineError(error) && attempt < 2) {
            setProfile((prev) => prev ?? fallbackProfile);
            setLoading(false);
            await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
            if (active && auth.currentUser?.uid === currentUser.uid) {
              return loadProfile(attempt + 1);
            }
            return;
          }

          console.error(
            'Firestore Error:',
            JSON.stringify(buildFirestoreErrorInfo(error, OperationType.GET, path))
          );
          setProfile((prev) => prev ?? fallbackProfile);
        } finally {
          if (active) setLoading(false);
        }
      };

      await loadProfile();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = async () => {
    const { signInWithPopup, googleProvider } = await import('../lib/firebase');
    await signInWithPopup(auth, googleProvider);
  };

  const signOutUser = async () => {
    const { signOut } = await import('../lib/firebase');
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, signIn, signOut: signOutUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
