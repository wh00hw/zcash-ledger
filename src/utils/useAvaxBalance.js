import { useCallback, useEffect, useState } from 'react';
import { useWeb3ModalAccount } from '@web3modal/ethers/react';
import { JsonRpcProvider, formatEther } from 'ethers';
import { TIPPING_CHAIN_ID } from './tippingChain';

const RPC_BY_CHAIN = {
    43113: 'https://api.avax-test.network/ext/bc/C/rpc',
    43114: 'https://api.avax.network/ext/bc/C/rpc'
};

export function useAvaxBalance({ pollMs = 30000 } = {}) {
    const { address, isConnected } = useWeb3ModalAccount();
    const [balance, setBalance] = useState(null);
    const [loading, setLoading] = useState(false);

    const refresh = useCallback(async () => {
        if (!address || !isConnected) {
            setBalance(null);
            return;
        }
        const rpcUrl = RPC_BY_CHAIN[TIPPING_CHAIN_ID];
        if (!rpcUrl) {
            console.warn(`[useAvaxBalance] no RPC for chain ${TIPPING_CHAIN_ID}`);
            return;
        }
        setLoading(true);
        try {
            const provider = new JsonRpcProvider(rpcUrl);
            const bal = await provider.getBalance(address);
            setBalance(bal);
        } catch (e) {
            console.error('[useAvaxBalance]', e);
        } finally {
            setLoading(false);
        }
    }, [address, isConnected]);

    useEffect(() => {
        refresh();
        if (!address) return undefined;
        const onFocus = () => refresh();
        window.addEventListener('focus', onFocus);
        const id = setInterval(refresh, pollMs);
        return () => {
            window.removeEventListener('focus', onFocus);
            clearInterval(id);
        };
    }, [refresh, address, pollMs]);

    const balanceAvax = balance != null ? parseFloat(formatEther(balance)) : null;
    const isZero = balance != null && balance === 0n;

    return { balance, balanceAvax, isZero, loading, refresh };
}
