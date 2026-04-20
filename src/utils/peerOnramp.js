import { peerExtensionSdk } from '@zkp2p/sdk';

export const SUPPORTED_CHAIN_ID = 43114;
export const SUPPORTED_CHAIN_HEX = '0xa86a';
export const SUPPORTED_CHAIN_NAME = 'Avalanche';
export const PEER_AVAX_TOKEN = `${SUPPORTED_CHAIN_ID}:0x0000000000000000000000000000000000000000`;
export const PEER_DEMO_URL = 'https://demo.peer.xyz';

export const PAYMENT_PLATFORMS = [
    { id: 'venmo', label: 'Venmo' },
    { id: 'revolut', label: 'Revolut' },
    { id: 'wise', label: 'Wise' },
    { id: 'cash_app', label: 'Cash App' }
];

export const FIAT_CURRENCIES = ['USD', 'EUR'];

export function detectEnvironment() {
    if (typeof window === 'undefined') {
        return { platform: 'unknown', browser: 'unknown' };
    }
    const ua = navigator.userAgent || '';
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const narrow = window.innerWidth < 768;
    const mobileUa = /Mobile|Android|iPhone|iPad|iPod/.test(ua);
    const platform = (coarsePointer || narrow || mobileUa) ? 'mobile' : 'desktop';

    const chromiumUa = /Chrome|Chromium|Brave|Edg/.test(ua);
    const mobileChrome = /Mobile|Android|iPhone|iPad/.test(ua);
    const browser = chromiumUa && !mobileChrome ? 'chromium' : 'other';

    return { platform, browser };
}

export function isEnvironmentSupported() {
    const { platform, browser } = detectEnvironment();
    return platform === 'desktop' && browser === 'chromium';
}

export async function getExtensionState() {
    try {
        return await peerExtensionSdk.getState();
    } catch (e) {
        console.error('[peerOnramp] getState failed:', e);
        return 'needs_install';
    }
}

export function openInstallPage() {
    peerExtensionSdk.openInstallPage();
}

export async function requestConnection() {
    try {
        return await peerExtensionSdk.requestConnection();
    } catch (e) {
        console.error('[peerOnramp] requestConnection failed:', e);
        return false;
    }
}

export function startOnramp(params) {
    peerExtensionSdk.onramp(params);
}

export function subscribeFulfilled(callback) {
    try {
        return peerExtensionSdk.onIntentFulfilled(callback);
    } catch (e) {
        console.error('[peerOnramp] subscribe failed:', e);
        return () => { };
    }
}

export function getChainName(chainId) {
    if (chainId === 43114) return 'Avalanche';
    if (chainId === 43113) return 'Avalanche Fuji (testnet)';
    if (chainId === 1) return 'Ethereum';
    if (chainId === 8453) return 'Base';
    if (chainId === 137) return 'Polygon';
    return `chain ${chainId}`;
}
