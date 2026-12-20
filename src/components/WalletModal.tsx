import { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Wallet,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ShieldCheck,
  Info,
} from 'lucide-react';
import { useWallet } from '../contexts/WalletContext';
import { getWalletOptions, networkDisplayName, shortenAddress } from '../lib/wallets';
import { cn } from '../lib/utils';

export function WalletModal() {
  const {
    wallet,
    connecting,
    walletModalOpen,
    closeWalletModal,
    connect,
    disconnect,
    walletError,
    clearWalletError,
  } = useWallet();

  const options = useMemo(() => {
    return walletModalOpen ? getWalletOptions() : [];
  }, [walletModalOpen]);

  return (
    <AnimatePresence>
      {walletModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[120] flex items-end md:items-center justify-center p-0 md:p-6">
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="bg-white rounded-t-[40px] md:rounded-[40px] w-full max-w-lg max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="p-7 border-b border-gray-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-2xl">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-gray-900 tracking-tight">Connect Wallet</h2>
                  <p className="text-xs text-gray-500 font-medium">
                    Sign cryptographic content ownership proofs
                  </p>
                </div>
              </div>
              <button
                onClick={closeWalletModal}
                aria-label="Close wallet modal"
                className="p-2.5 bg-gray-50 rounded-2xl text-gray-400 hover:text-gray-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-7 space-y-5">
              {wallet && (
                <div className="p-4 rounded-3xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-emerald-800 text-xs font-black uppercase tracking-wider">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Connected via {wallet.providerName}
                    </div>
                    <p className="text-sm font-mono text-emerald-900 mt-1 truncate">
                      {shortenAddress(wallet.address)}
                    </p>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      {networkDisplayName(wallet.network)}
                    </p>
                  </div>
                  <button
                    onClick={disconnect}
                    className="px-3.5 py-2 bg-white border border-emerald-200 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              )}

              {walletError && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="flex-1">{walletError}</span>
                  <button onClick={clearWalletError} className="text-red-500 hover:text-red-700">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 text-xs text-indigo-900 flex items-start gap-2.5 leading-relaxed">
                <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <p>
                  <strong>How networks match wallets:</strong> Use <strong>Freighter</strong> for{' '}
                  <strong>Stellar (Soroban)</strong> smart contracts, <strong>MetaMask / Trust / Coinbase</strong>{' '}
                  for <strong>Ethereum / EVM</strong>, and <strong>Phantom</strong> for <strong>Solana</strong>.
                  Each post computes a real SHA-256 content hash and requests a wallet signature to verify authorship.
                </p>
              </div>

              <div className="space-y-2.5">
                {options.map((opt) => {
                  const isCurrent = wallet?.providerId === opt.id;
                  return (
                    <div
                      key={opt.id}
                      className={cn(
                        'p-4 rounded-3xl border transition-all flex items-center justify-between gap-3',
                        isCurrent
                          ? 'bg-emerald-50/50 border-emerald-300'
                          : opt.detected
                            ? 'bg-white border-gray-200 hover:border-indigo-300'
                            : 'bg-gray-50/70 border-gray-100'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-gray-900 text-sm">{opt.name}</span>
                          <span
                            className={cn(
                              'text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md',
                              opt.network === 'stellar'
                                ? 'bg-amber-100 text-amber-800'
                                : opt.network === 'solana'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-indigo-100 text-indigo-700'
                            )}
                          >
                            {opt.networkLabel}
                          </span>
                          {opt.detected && (
                            <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">
                              Detected
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-1">{opt.description}</p>
                      </div>

                      {opt.detected ? (
                        <button
                          onClick={() => connect(opt.id).catch(() => undefined)}
                          disabled={connecting}
                          className={cn(
                            'px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition-colors disabled:opacity-50',
                            isCurrent
                              ? 'bg-emerald-600 text-white'
                              : 'bg-gray-900 text-white hover:bg-black'
                          )}
                        >
                          {isCurrent ? 'Reconnect' : connecting ? 'Waiting...' : 'Connect'}
                        </button>
                      ) : (
                        <a
                          href={opt.installUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-100 transition-colors flex items-center gap-1.5 shrink-0"
                        >
                          Install
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-gray-400 pt-1">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Keys never leave your wallet extension. Only public addresses and signatures are saved.</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
