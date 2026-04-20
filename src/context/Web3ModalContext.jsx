import { createWeb3Modal, defaultConfig } from '@web3modal/ethers/react'

// 1. Get projectId
const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || 'YOUR_PROJECT_ID'

// 2. Set chains
const fuji = {
    chainId: 43113,
    name: 'Avalanche Fuji',
    currency: 'AVAX',
    explorerUrl: 'https://testnet.snowtrace.io',
    rpcUrl: 'https://api.avax-test.network/ext/bc/C/rpc'
}

const avalanche = {
    chainId: 43114,
    name: 'Avalanche',
    currency: 'AVAX',
    explorerUrl: 'https://snowtrace.io',
    rpcUrl: 'https://api.avax.network/ext/bc/C/rpc'
}

// 3. Create a metadata object
// url MUST match the actual browser origin, otherwise Reown's OAuth popup
// opens blank (about:blank) because the handshake is rejected.
const runtimeOrigin = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://eavesdrop.stream'

const metadata = {
    name: 'Eavesdrop',
    description: 'A safe space for your secrets.',
    url: runtimeOrigin,
    icons: [`${runtimeOrigin}/logo.svg`]
}

// 4. Create Ethers config
const ethersConfig = defaultConfig({
    /*Required*/
    metadata,

    /*Optional*/
    enableEIP6963: true, // true by default
    enableInjected: true, // true by default
    enableCoinbase: true, // true by default
    rpcUrl: 'https://cloudflare-eth.com', // used for the Coinbase SDK
    defaultChainId: 43113 // used for the Coinbase SDK
})

// 5. Create a Web3Modal instance
createWeb3Modal({
    ethersConfig,
    chains: [fuji, avalanche],
    projectId,
    enableAnalytics: true,
    // Allow unsupported chains - social users don't need specific network
    // Wallet users will be prompted to switch when they try to tip
    allowUnsupportedChain: true,
    themeMode: 'dark',
    themeVariables: {
        '--w3m-accent': '#F4C2C2',
        '--w3m-border-radius-master': '16px'
    }
})

export function Web3ModalProvider({ children }) {
    return children
}
