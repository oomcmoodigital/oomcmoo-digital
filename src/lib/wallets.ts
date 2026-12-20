export type WalletNetwork = 'evm' | 'solana' | 'stellar';

export type WalletProviderId =
  | 'metamask'
  | 'phantom'
  | 'trust'
  | 'coinbase'
  | 'freighter'
  | 'injected_evm';

export interface WalletOption {
  id: WalletProviderId;
  name: string;
  network: WalletNetwork;
  networkLabel: string;
  description: string;
  installUrl: string;
  recommended?: boolean;
  detected: boolean;
}

export interface ConnectedWallet {
  providerId: WalletProviderId;
  providerName: string;
  address: string;
  network: WalletNetwork;
  chainId?: string;
}

interface Eip1193Provider {
  isMetaMask?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isPhantom?: boolean;
  providers?: Eip1193Provider[];
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

interface PhantomSolanaProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
  disconnect?: () => Promise<void>;
  signMessage: (message: Uint8Array, display?: string) => Promise<{ signature: Uint8Array }>;
}

interface FreighterApi {
  isConnected?: () => Promise<{ isConnected: boolean } | boolean>;
  requestAccess?: () => Promise<{ address?: string; error?: string } | string>;
  getAddress?: () => Promise<{ address?: string; error?: string } | string>;
  getPublicKey?: () => Promise<string>;
  signMessage?: (
    message: string,
    opts?: { address?: string }
  ) => Promise<{ signedMessage?: string; error?: string } | string>;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
    trustwallet?: Eip1193Provider;
    coinbaseWalletExtension?: Eip1193Provider;
    phantom?: {
      solana?: PhantomSolanaProvider;
      ethereum?: Eip1193Provider;
    };
    solana?: PhantomSolanaProvider;
    freighterApi?: FreighterApi;
  }
}

function getAllEvmProviders(): Eip1193Provider[] {
  if (typeof window === 'undefined') return [];
  const eth = window.ethereum;
  if (!eth) return [];
  if (Array.isArray(eth.providers) && eth.providers.length > 0) {
    return eth.providers;
  }
  return [eth];
}

function getMetaMaskProvider(): Eip1193Provider | null {
  const providers = getAllEvmProviders();
  return (
    providers.find((p) => p.isMetaMask && !p.isTrust && !p.isTrustWallet && !p.isPhantom) ||
    providers.find((p) => p.isMetaMask) ||
    null
  );
}

function getTrustProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  if (window.trustwallet) return window.trustwallet;
  const providers = getAllEvmProviders();
  return providers.find((p) => p.isTrust || p.isTrustWallet) || null;
}

function getCoinbaseProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  if (window.coinbaseWalletExtension) return window.coinbaseWalletExtension;
  const providers = getAllEvmProviders();
  return providers.find((p) => p.isCoinbaseWallet) || null;
}

function getPhantomSolanaProvider(): PhantomSolanaProvider | null {
  if (typeof window === 'undefined') return null;
  if (window.phantom?.solana?.isPhantom) return window.phantom.solana;
  if (window.solana?.isPhantom) return window.solana;
  return null;
}

function getFreighterProvider(): FreighterApi | null {
  if (typeof window === 'undefined') return null;
  return window.freighterApi || null;
}

function getGenericEvmProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  return window.ethereum || null;
}

export function getWalletOptions(): WalletOption[] {
  const metamask = Boolean(getMetaMaskProvider());
  const phantom = Boolean(getPhantomSolanaProvider() || window?.phantom?.ethereum);
  const trust = Boolean(getTrustProvider());
  const freighter = Boolean(getFreighterProvider());
  const coinbase = Boolean(getCoinbaseProvider());
  const otherEvm = Boolean(getGenericEvmProvider());

  return [
    {
      id: 'freighter',
      name: 'Freighter',
      network: 'stellar',
      networkLabel: 'Stellar / Soroban',
      description: 'Official browser wallet for Stellar smart contracts (Soroban).',
      installUrl: 'https://www.freighter.app/',
      recommended: true,
      detected: freighter,
    },
    {
      id: 'metamask',
      name: 'MetaMask',
      network: 'evm',
      networkLabel: 'Ethereum / EVM',
      description: 'Connect & sign content ownership proofs via EIP-191 (Ethereum, Polygon, Base).',
      installUrl: 'https://metamask.io/download/',
      recommended: true,
      detected: metamask,
    },
    {
      id: 'phantom',
      name: 'Phantom',
      network: 'solana',
      networkLabel: 'Solana',
      description: 'Connect & sign Ed25519 ownership proofs on Solana.',
      installUrl: 'https://phantom.app/',
      recommended: true,
      detected: phantom,
    },
    {
      id: 'trust',
      name: 'Trust Wallet',
      network: 'evm',
      networkLabel: 'Ethereum / EVM',
      description: 'Multi-chain wallet with EVM message signing support.',
      installUrl: 'https://trustwallet.com/download',
      detected: trust,
    },
    {
      id: 'coinbase',
      name: 'Coinbase Wallet',
      network: 'evm',
      networkLabel: 'Ethereum / EVM',
      description: 'Self-custody wallet compatible with Ethereum, Base, and Polygon.',
      installUrl: 'https://www.coinbase.com/wallet/downloads',
      detected: coinbase,
    },
    {
      id: 'injected_evm',
      name: 'Other EVM Wallet',
      network: 'evm',
      networkLabel: 'EIP-1193',
      description: 'Rabby, Brave Wallet, OKX, or any other injected Ethereum wallet.',
      installUrl: 'https://ethereum.org/en/wallets/find-wallet/',
      detected: otherEvm,
    },
  ];
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function utf8ToHex(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return '0x' + bytesToHex(bytes);
}

export async function connectWalletProvider(providerId: WalletProviderId): Promise<ConnectedWallet> {
  if (providerId === 'freighter') {
    const freighter = getFreighterProvider();
    if (!freighter) {
      throw new Error('Freighter extension not detected. Install Freighter to connect a Stellar wallet.');
    }
    let address = '';
    if (typeof freighter.requestAccess === 'function') {
      const res = await freighter.requestAccess();
      if (typeof res === 'string') {
        address = res;
      } else if (res?.address) {
        address = res.address;
      } else if (res?.error) {
        throw new Error(res.error);
      }
    } else if (typeof freighter.getPublicKey === 'function') {
      address = await freighter.getPublicKey();
    } else if (typeof freighter.getAddress === 'function') {
      const res = await freighter.getAddress();
      address = typeof res === 'string' ? res : res?.address || '';
    }
    if (!address) {
      throw new Error('Could not retrieve Stellar public key from Freighter.');
    }
    return {
      providerId: 'freighter',
      providerName: 'Freighter',
      address,
      network: 'stellar',
      chainId: 'stellar',
    };
  }

  if (providerId === 'phantom') {
    const sol = getPhantomSolanaProvider();
    if (sol) {
      const res = await sol.connect();
      return {
        providerId: 'phantom',
        providerName: 'Phantom',
        address: res.publicKey.toString(),
        network: 'solana',
        chainId: 'solana-mainnet',
      };
    }
    const phantomEvm = window?.phantom?.ethereum;
    if (phantomEvm) {
      const accounts = (await phantomEvm.request({ method: 'eth_requestAccounts' })) as string[];
      if (!accounts?.[0]) throw new Error('No accounts returned from Phantom.');
      const chainId = (await phantomEvm.request({ method: 'eth_chainId' })) as string;
      return {
        providerId: 'phantom',
        providerName: 'Phantom (EVM)',
        address: accounts[0],
        network: 'evm',
        chainId,
      };
    }
    throw new Error('Phantom extension not detected. Please install Phantom Wallet.');
  }

  let evmProvider: Eip1193Provider | null = null;
  let providerName = 'EVM Wallet';

  if (providerId === 'metamask') {
    evmProvider = getMetaMaskProvider();
    providerName = 'MetaMask';
  } else if (providerId === 'trust') {
    evmProvider = getTrustProvider();
    providerName = 'Trust Wallet';
  } else if (providerId === 'coinbase') {
    evmProvider = getCoinbaseProvider();
    providerName = 'Coinbase Wallet';
  } else {
    evmProvider = getGenericEvmProvider();
    providerName = 'EVM Wallet';
  }

  if (!evmProvider) {
    throw new Error(`${providerName} extension not detected in this browser.`);
  }

  const accounts = (await evmProvider.request({ method: 'eth_requestAccounts' })) as string[];
  if (!accounts || !accounts[0]) {
    throw new Error(`No account authorized in ${providerName}.`);
  }

  let chainId: string | undefined;
  try {
    chainId = (await evmProvider.request({ method: 'eth_chainId' })) as string;
  } catch {
    chainId = undefined;
  }

  return {
    providerId,
    providerName,
    address: accounts[0],
    network: 'evm',
    chainId,
  };
}

export async function signOwnershipStatement(
  wallet: ConnectedWallet,
  statement: string
): Promise<string> {
  if (wallet.network === 'stellar') {
    const freighter = getFreighterProvider();
    if (!freighter || typeof freighter.signMessage !== 'function') {
      throw new Error(
        'Your Freighter version does not expose message signing on window.freighterApi. Upgrade Freighter or sign with MetaMask/Phantom/Trust Wallet.'
      );
    }
    const res = await freighter.signMessage(statement, { address: wallet.address });
    if (typeof res === 'string') return res;
    if (res?.signedMessage) return res.signedMessage;
    throw new Error(res?.error || 'Freighter declined to sign the ownership statement.');
  }

  if (wallet.network === 'solana') {
    const sol = getPhantomSolanaProvider();
    if (!sol) throw new Error('Phantom wallet is not available to sign.');
    const encoded = new TextEncoder().encode(statement);
    const { signature } = await sol.signMessage(encoded, 'utf8');
    return '0x' + bytesToHex(signature);
  }

  let evmProvider: Eip1193Provider | null = null;
  if (wallet.providerId === 'metamask') evmProvider = getMetaMaskProvider();
  else if (wallet.providerId === 'trust') evmProvider = getTrustProvider();
  else if (wallet.providerId === 'coinbase') evmProvider = getCoinbaseProvider();
  else if (wallet.providerId === 'phantom') evmProvider = window?.phantom?.ethereum || null;
  else evmProvider = getGenericEvmProvider();

  if (!evmProvider) {
    throw new Error(`${wallet.providerName} provider is no longer available.`);
  }

  const hexMessage = utf8ToHex(statement);
  const sig = (await evmProvider.request({
    method: 'personal_sign',
    params: [hexMessage, wallet.address],
  })) as string;

  return sig;
}

export async function sha256ContentHash(input: {
  type: string;
  title?: string;
  body?: string;
  mediaUrl?: string;
  authorId: string;
}): Promise<string> {
  const canonical = JSON.stringify({
    v: 1,
    app: 'oOMCMOo Digital',
    authorId: input.authorId,
    type: input.type,
    title: input.title || '',
    body: input.body || '',
    media: input.mediaUrl || '',
  });
  const data = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return 'sha256:' + bytesToHex(new Uint8Array(digest));
}

export function buildOwnershipStatement(params: {
  authorId: string;
  contentType: string;
  contentHash: string;
  walletAddress: string;
  walletNetwork: WalletNetwork;
  timestampIso: string;
}): string {
  return [
    'oOMCMOo Digital Content Ownership Claim',
    `Author UID: ${params.authorId}`,
    `Content Type: ${params.contentType}`,
    `Content Hash: ${params.contentHash}`,
    `Network: ${params.walletNetwork.toUpperCase()}`,
    `Owner Wallet: ${params.walletAddress}`,
    `Timestamp: ${params.timestampIso}`,
  ].join('\n');
}

export function shortenAddress(address?: string | null): string {
  if (!address) return '';
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function networkDisplayName(network?: WalletNetwork): string {
  if (network === 'stellar') return 'Stellar (Soroban)';
  if (network === 'solana') return 'Solana';
  if (network === 'evm') return 'Ethereum / EVM';
  return 'Unknown Network';
}
