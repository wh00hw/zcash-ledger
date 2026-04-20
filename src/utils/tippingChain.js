const envChainId = parseInt(import.meta.env.VITE_TIPPING_CHAIN_ID || '43113', 10);

export const TIPPING_CHAIN_ID = envChainId;
export const TIPPING_CHAIN_HEX = `0x${envChainId.toString(16)}`;

export function isOnTippingChain(chainId) {
    if (chainId == null) return false;
    return Number(chainId) === TIPPING_CHAIN_ID;
}
