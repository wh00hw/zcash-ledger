import { useCallback, useEffect, useState } from 'react';
import { useWeb3ModalAccount, useWeb3ModalProvider } from '@web3modal/ethers/react';
import { BrowserProvider, formatEther } from 'ethers';

export function useAvaxBalance({ pollMs = 30000 } = {}) {
    const { address, isConnected } = useWeb3ModalAccount();
    const { walletProvider } = useWeb3ModalProvider();
    const [balance, setBalance] = useState(null);
    const [loading, setLoading] = useState(false);

    const refresh = useCallback(async () => {
        if (!address || !walletProvider || !isConnected) {
            setBalance(null);
            return;
        }
        setLoading(true);
        try {
            const provider = new BrowserProvider(walletProvider);
            const bal = await provider.getBalance(address);
            setBalance(bal);
        } catch (e) {
            console.error('[useAvaxBalance]', e);
        } finally {
            setLoading(false);
        }
    }, [address, walletProvider, isConnected]);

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
