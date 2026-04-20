import React, { useState, useEffect, useCallback } from 'react';
import {
    Dialog,
    DialogContent,
    DialogActions,
    Button,
    CircularProgress,
    Box,
    Typography
} from '@mui/material';
import FloatingTipButton from './FloatingTipButton';
import TippingBottomSheet from './TippingBottomSheet';
import { useTheme, alpha } from '@mui/material/styles';
import { useSwitchNetwork, useWeb3ModalAccount } from '@web3modal/ethers/react';
import { TIPPING_CHAIN_ID, isOnTippingChain } from '../utils/tippingChain';

const TippingPanel = React.forwardRef((
    {
        socket,
        roomId,
        isOrganizer,
        linkedWallet,
        walletProvider,
        onConnectWallet,
        onButtonRender
    },
    ref
) => {
    const [tippingConfig, setTippingConfig] = useState(null);
    const [roomTips, setRoomTips] = useState({ total: '0', topTippers: [], recentTips: [] });
    const [bottomSheetOpen, setBottomSheetOpen] = useState(false);
    const [customAmount, setCustomAmount] = useState('');
    const [isTipping, setIsTipping] = useState(false);
    const [txStatus, setTxStatus] = useState(null); // 'pending', 'success', 'error'
    const [hasNewTip, setHasNewTip] = useState(false);

    // Withdrawal State
    const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false);
    const [withdrawStatus, setWithdrawStatus] = useState(null); // 'pending', 'success', 'error'

    // Helper: get the EIP-1193 provider (Web3Modal's walletProvider on iOS/WalletConnect, fallback to window.ethereum)
    const getProvider = useCallback(() => {
        if (walletProvider) return walletProvider;
        if (typeof window !== 'undefined' && window.ethereum) return window.ethereum;
        return null;
    }, [walletProvider]);

    const { chainId } = useWeb3ModalAccount();
    const { switchNetwork } = useSwitchNetwork();

    // Ensures the wallet is on the tipping chain before signing a tx.
    // Uses Web3Modal's own switchNetwork (works for both WalletConnect and embedded/social wallets)
    // rather than wallet_switchEthereumChain via EIP-1193 (blocked by the embedded-wallet RPC whitelist).
    const ensureChain = useCallback(async () => {
        if (isOnTippingChain(chainId)) return;
        await switchNetwork(TIPPING_CHAIN_ID);
    }, [chainId, switchNetwork]);

    // EXPOSE METHODS TO PARENT (RoomView)
    React.useImperativeHandle(ref, () => ({
        hasTips: () => parseFloat(roomTips.total) > 0,
        openWithdrawDialog: () => setWithdrawDialogOpen(true),
        // Expose the floating button to be rendered elsewhere
        renderFloatingButton: () => (
            <FloatingTipButton
                totalTips={roomTips.total}
                hasNewTip={hasNewTip}
                onClick={() => setBottomSheetOpen(true)}
                enabled={tippingConfig?.enabled}
            />
        )
    }));

    // Notify parent when button needs re-render
    useEffect(() => {
        if (onButtonRender && tippingConfig) {
            onButtonRender(
                <FloatingTipButton
                    totalTips={roomTips.total}
                    hasNewTip={hasNewTip}
                    onClick={() => setBottomSheetOpen(true)}
                    enabled={tippingConfig?.enabled}
                />
            );
        }
    }, [roomTips.total, hasNewTip, tippingConfig, onButtonRender]);

    const handleWithdraw = async () => {
        if (!linkedWallet) {
            onConnectWallet?.();
            return;
        }
        setWithdrawStatus('pending');

        try {
            socket.emit('prepare-withdraw', { roomId }, async (res) => {
                if (!res.success) {
                    console.error(res.error);
                    setWithdrawStatus('error');
                    return;
                }

                try {
                    const provider = getProvider();
                    if (!provider) {
                        console.error('[WITHDRAW] No wallet provider available');
                        setWithdrawStatus('error');
                        return;
                    }
                    await ensureChain();
                    const txHash = await provider.request({
                        method: 'eth_sendTransaction',
                        params: [
                            {
                                from: linkedWallet,
                                to: res.transaction.to,
                                data: res.transaction.data
                            }
                        ]
                    });

                    socket.emit('tip-confirmed', { roomId, txHash, amount: 'WITHDRAW' });

                    setWithdrawStatus('success');

                    // After successful withdrawal, delete the room
                    setTimeout(() => {
                        socket.emit('delete-room', { roomId });
                        setWithdrawDialogOpen(false);
                        setWithdrawStatus(null); // Reset for next time
                    }, 2000);
                } catch (txErr) {
                    console.error('User rejected or failed:', txErr);
                    setWithdrawStatus('error');
                    // Reset error status after 3 seconds so user can retry
                    setTimeout(() => setWithdrawStatus(null), 3000);
                }
            });
        } catch (e) {
            console.error(e);
            setWithdrawStatus('error');
        }
    };

    // Config fetch & Listeners
    useEffect(() => {
        if (!socket) return;
        socket.emit('get-tipping-config', (config) => setTippingConfig(config));
        socket.emit('get-room-tips', { roomId }, (data) => setRoomTips(data));

        const handleTipReceived = (tipData) => {
            setRoomTips((prev) => ({
                ...prev,
                total: tipData.totalTipped,
                recentTips: [
                    {
                        tipper: tipData.tipper,
                        amount: tipData.amount,
                        txHash: tipData.txHash,
                        timestamp: Date.now()
                    },
                    ...prev.recentTips.slice(0, 4)
                ]
            }));
            // Trigger animation
            setHasNewTip(true);
            setTimeout(() => setHasNewTip(false), 1500);
        };
        socket.on('tip-received', handleTipReceived);
        return () => socket.off('tip-received', handleTipReceived);
    }, [socket, roomId]);

    const sendTip = useCallback(
        async (amount) => {
            const val = parseFloat(amount || customAmount);
            if (!val || val < 0.001) return;

            if (!linkedWallet) {
                onConnectWallet?.();
                return;
            }

            setIsTipping(true);
            setTxStatus('pending');

            try {
                socket.emit('prepare-tip', { roomId, amount: val.toString() }, async (res) => {
                    if (!res.success) throw new Error(res.error);
                    try {
                        const provider = getProvider();
                        if (!provider) {
                            throw new Error('No wallet provider available. Please reconnect your wallet.');
                        }
                        await ensureChain();
                        const txHash = await provider.request({
                            method: 'eth_sendTransaction',
                            params: [
                                {
                                    from: linkedWallet,
                                    to: res.transaction.to,
                                    data: res.transaction.data,
                                    value: '0x' + BigInt(res.transaction.value).toString(16)
                                }
                            ]
                        });
                        socket.emit('tip-confirmed', { roomId, txHash, amount: val.toString() });
                        setTxStatus('success');
                        setCustomAmount('');
                        setTimeout(() => setTxStatus(null), 3000);
                        // Close bottom sheet on success
                        setTimeout(() => setBottomSheetOpen(false), 2000);
                    } catch (txErr) {
                        console.error(txErr);
                        setTxStatus('error');
                        setTimeout(() => setTxStatus(null), 3000);
                    }
                    setIsTipping(false);
                });
            } catch (err) {
                console.error(err);
                setTxStatus('error');
                setIsTipping(false);
                setTimeout(() => setTxStatus(null), 3000);
            }
        },
        [socket, roomId, linkedWallet, customAmount, onConnectWallet, getProvider, ensureChain]
    );

    const theme = useTheme();

    if (!tippingConfig?.enabled) return null;

    return (
        <>
            {/* Bottom Sheet */}
            <TippingBottomSheet
                open={bottomSheetOpen}
                onClose={() => setBottomSheetOpen(false)}
                roomTips={roomTips}
                customAmount={customAmount}
                setCustomAmount={setCustomAmount}
                isTipping={isTipping}
                txStatus={txStatus}
                linkedWallet={linkedWallet}
                onConnectWallet={onConnectWallet}
                onSendTip={sendTip}
            />

            {/* Withdrawal Confirmation Dialog */}
            <Dialog
                open={withdrawDialogOpen}
                onClose={() => !withdrawStatus && setWithdrawDialogOpen(false)}
                PaperProps={{
                    sx: {
                        borderRadius: 3,
                        bgcolor: alpha(theme.palette.background.paper, 0.9),
                        backdropFilter: 'blur(20px)',
                        border: `1px solid ${alpha(theme.palette.divider, 0.1)}`,
                        boxShadow: `0 24px 48px ${alpha(theme.palette.common.black, 0.5)}`,
                        backgroundImage: 'none',
                        maxWidth: 400
                    }
                }}
                BackdropProps={{
                    sx: {
                        backdropFilter: 'blur(4px)',
                        bgcolor: alpha(theme.palette.background.default, 0.7)
                    }
                }}
            >
                {/* Custom Header */}
                <Box sx={{ pt: 4, px: 3, pb: 1, textAlign: 'center' }}>
                    <Typography variant="h5" fontWeight="900" sx={{ mb: 1 }}>
                        Close Room & Withdraw?
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                        You are about to close this room and withdraw{' '}
                        <Box component="span" sx={{ color: 'primary.main', fontWeight: 'bold' }}>
                            {parseFloat(roomTips.total).toFixed(3)} AVAX
                        </Box>
                    </Typography>
                </Box>

                <DialogContent sx={{ px: 3, pb: 2 }}>
                    <Box
                        sx={{
                            mt: 2,
                            p: 2,
                            bgcolor: alpha(theme.palette.background.default, 0.5),
                            borderRadius: 2,
                            border: `1px solid ${alpha(theme.palette.divider, 0.1)}`
                        }}
                    >
                        <Typography variant="caption" display="block" color="text.secondary" sx={{ mb: 0.5 }}>
                            • Platform Fee: 10%
                        </Typography>
                        <Typography variant="caption" display="block" color="warning.main" sx={{ mb: 1 }}>
                            • Gas Fee: Paid by you (~0.002 AVAX)
                        </Typography>
                        <Typography
                            variant="body2"
                            sx={{
                                fontWeight: 'bold',
                                color: '#E84142', // Explicit red for warning
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1,
                                justifyContent: 'center',
                                bgcolor: alpha('#E84142', 0.1),
                                py: 1,
                                borderRadius: 1
                            }}
                        >
                            ⚠️ The room will be permanently closed.
                        </Typography>
                    </Box>

                    {withdrawStatus === 'success' && (
                        <Typography color="success.main" sx={{ mt: 2, textAlign: 'center', fontWeight: 'bold' }}>
                            Withdrawal Successful! Funds sent.
                        </Typography>
                    )}
                    {withdrawStatus === 'error' && (
                        <Typography color="error" sx={{ mt: 2, textAlign: 'center' }}>
                            Withdrawal Failed. Try again later.
                        </Typography>
                    )}
                </DialogContent>

                <DialogActions sx={{ p: 3, pt: 1, justifyContent: 'center', gap: 1.5 }}>
                    <Button
                        onClick={() => setWithdrawDialogOpen(false)}
                        disabled={withdrawStatus === 'pending'}
                        variant="outlined"
                        color="inherit"
                        sx={{
                            borderRadius: 3,
                            px: 3,
                            borderColor: alpha(theme.palette.divider, 0.2),
                            color: 'text.secondary',
                            '&:hover': {
                                borderColor: 'text.primary',
                                color: 'text.primary'
                            }
                        }}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleWithdraw}
                        variant="contained"
                        disabled={withdrawStatus === 'pending' || withdrawStatus === 'success'}
                        startIcon={withdrawStatus === 'pending' ? <CircularProgress size={16} color="inherit" /> : null}
                        sx={{
                            borderRadius: 3,
                            px: 3,
                            fontWeight: 'bold',
                            bgcolor: '#E84142',
                            boxShadow: `0 4px 14px ${alpha('#E84142', 0.4)}`,
                            '&:hover': {
                                bgcolor: '#d63031',
                                boxShadow: `0 6px 20px ${alpha('#E84142', 0.5)}`
                            }
                        }}
                    >
                        {withdrawStatus === 'pending' ? 'Processing...' : 'Close & Withdraw'}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
});

export default TippingPanel;
