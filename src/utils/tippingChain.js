const envChainId = parseInt(import.meta.env.VITE_TIPPING_CHAIN_ID || '43113', 10);

export const TIPPING_CHAIN_ID = envChainId;
export const TIPPING_CHAIN_HEX = `0x${envChainId.toString(16)}`;

const CHAIN_DEFS = {
    43113: {
        chainId: '0xa869',
        chainName: 'Avalanche Fuji',
        nativeCurrency: { name: 'AVAX', symbol: 'AVAX', decimals: 18 },
        rpcUrls: ['https://api.avax-test.network/ext/bc/C/rpc'],
        blockExplorerUrls: ['https://testnet.snowtrace.io']
    },
    43114: {
        chainId: '0xa86a',
        chainName: 'Avalanche C-Chain',
        nativeCurrency: { name: 'AVAX', symbol: 'AVAX', decimals: 18 },
        rpcUrls: ['https://api.avax.network/ext/bc/C/rpc'],
        blockExplorerUrls: ['https://snowtrace.io']
    }
};

function toChainIdNumber(value) {
    if (value == null) return null;
    if (typeof value === 'number') return value;
    if (typeof value === 'bigint') return Number(value);
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
            return parseInt(trimmed, 16);
        }
        const n = Number(trimmed);
        return Number.isNaN(n) ? null : n;
    }
    return null;
}

export async function ensureTippingChain(provider) {
    if (!provider) throw new Error('No wallet provider available.');

    let currentChainNum = null;
    try {
        const raw = await provider.request({ method: 'eth_chainId' });
        currentChainNum = toChainIdNumber(raw);
    } catch (e) {
        console.warn('[ensureTippingChain] eth_chainId failed, continuing with switch', e);
    }

    if (currentChainNum === TIPPING_CHAIN_ID) {
        return;
    }

    try {
        await provider.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: TIPPING_CHAIN_HEX }]
        });
    } catch (err) {
        if (err?.code === 4902 || /Unrecognized chain|chain.*not.*added|4902/i.test(err?.message || '')) {
            const def = CHAIN_DEFS[TIPPING_CHAIN_ID];
            if (!def) {
                throw new Error(`Tipping chain ${TIPPING_CHAIN_ID} is not pre-configured. Add it manually in your wallet.`);
            }
            await provider.request({
                method: 'wallet_addEthereumChain',
                params: [def]
            });
            await provider.request({
                method: 'wallet_switchEthereumChain',
                params: [{ chainId: TIPPING_CHAIN_HEX }]
            });
        } else if (err?.code === 4001) {
            throw new Error('You need to approve the network switch to continue.');
        } else {
            throw err;
        }
    }
}
