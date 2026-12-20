import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import {
  connectWalletProvider,
  signOwnershipStatement,
  type ConnectedWallet,
  type WalletProviderId,
} from '../lib/wallets';
import { useAuth } from './AuthContext';
import {
  db,
  doc,
  setDoc,
  updateDoc,
  serverTimestamp,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { reportClientSecurityEvent } from '../services/gemini';

const STORAGE_KEY = 'oomcmoo_connected_wallet';

const VALID_PROVIDERS = new Set<WalletProviderId>([
  'metamask',
  'phantom',
  'trust',
  'coinbase',
  'freighter',
  'injected_evm',
]);
const VALID_NETWORKS = new Set(['evm', 'solana', 'stellar']);

function parseStoredWallet(raw: string | null): ConnectedWallet | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<ConnectedWallet>;
    if (
      data &&
      typeof data.address === 'string' &&
      data.address.length > 0 &&
      data.address.length <= 128 &&
      typeof data.providerName === 'string' &&
      data.providerName.length <= 60 &&
      data.providerId &&
      VALID_PROVIDERS.has(data.providerId) &&
      data.network &&
      VALID_NETWORKS.has(data.network)
    ) {
      return {
        providerId: data.providerId,
        providerName: data.providerName,
        address: data.address,
        network: data.network,
        chainId: typeof data.chainId === 'string' ? data.chainId.slice(0, 64) : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

interface WalletContextType {
  wallet: ConnectedWallet | null;
  connecting: boolean;
  walletModalOpen: boolean;
  openWalletModal: () => void;
  closeWalletModal: () => void;
  connect: (providerId: WalletProviderId) => Promise<ConnectedWallet>;
  disconnect: () => void;
  signStatement: (statement: string) => Promise<string>;
  walletError: string | null;
  clearWalletError: () => void;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [wallet, setWallet] = useState<ConnectedWallet | null>(() => {
    try {
      return parseStoredWallet(localStorage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  });
  const [connecting, setConnecting] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (wallet) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(wallet));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [wallet]);

  const connect = async (providerId: WalletProviderId): Promise<ConnectedWallet> => {
    setConnecting(true);
    setWalletError(null);
    try {
      const connected = await connectWalletProvider(providerId);
      setWallet(connected);
      setWalletModalOpen(false);

      if (user) {
        const walletFields = {
          walletAddress: connected.address.slice(0, 128),
          walletProvider: connected.providerId.slice(0, 40),
          walletNetwork: connected.network,
          updatedAt: serverTimestamp(),
        };
        try {
          await updateDoc(doc(db, 'users', user.uid), walletFields);
          await setDoc(
            doc(db, 'publicProfiles', user.uid),
            {
              uid: user.uid,
              displayName: (profile?.displayName || user.displayName || 'Anonymous').slice(0, 100),
              isPublic: true,
              ...walletFields,
            },
            { merge: true }
          );
        } catch (err) {
          console.error(
            'Firestore Error:',
            JSON.stringify(buildFirestoreErrorInfo(err, OperationType.UPDATE, `users/${user.uid}`))
          );
        }
      }

      return connected;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect wallet.';
      setWalletError(msg);
      throw err;
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => {
    setWallet(null);
    setWalletError(null);
  };

  const signStatement = async (statement: string): Promise<string> => {
    if (!wallet) {
      throw new Error('Connect a wallet first to sign this ownership proof.');
    }
    try {
      return await signOwnershipStatement(wallet, statement);
    } catch (err) {
      reportClientSecurityEvent(
        'wallet_signature_rejected',
        `Signature failed or rejected for provider ${wallet.providerId}`
      );
      throw err;
    }
  };

  return (
    <WalletContext.Provider
      value={{
        wallet,
        connecting,
        walletModalOpen,
        openWalletModal: () => {
          setWalletError(null);
          setWalletModalOpen(true);
        },
        closeWalletModal: () => setWalletModalOpen(false),
        connect,
        disconnect,
        signStatement,
        walletError,
        clearWalletError: () => setWalletError(null),
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return ctx;
}
