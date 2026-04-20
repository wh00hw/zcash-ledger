import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogActions,
    Button,
    CircularProgress,
    Box,
    Typography,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    IconButton,
    Link,
    Stack
} from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import {
    Close as CloseIcon,
    OpenInNew as OpenInNewIcon,
    ContentCopy as ContentCopyIcon,
    Extension as ExtensionIcon,
    CheckCircleOutline as CheckIcon,
    ErrorOutline as ErrorIcon,
    SwapHoriz as SwapHorizIcon,
    SmartphoneOutlined as SmartphoneIcon,
    WebOutlined as WebIcon,
    Launch as LaunchIcon
} from '@mui/icons-material';
import { motion } from 'framer-motion';
import {
    detectEnvironment,
    getExtensionState,
    openInstallPage,
    requestConnection,
    startOnramp,
    subscribeFulfilled,
    getChainName,
    PEER_AVAX_TOKEN,
    PEER_DEMO_URL,
    SUPPORTED_CHAIN_ID,
    SUPPORTED_CHAIN_HEX,
    SUPPORTED_CHAIN_NAME,
    PAYMENT_PLATFORMS,
    FIAT_CURRENCIES
} from '../utils/peerOnramp';
import { formatAddress } from '../utils/format';

const QUICK_AMOUNTS = ['10', '25', '50'];

const OnrampDialog = ({ open, onClose, address, walletProvider, chainId, onSuccess }) => {
    const theme = useTheme();
    const [status, setStatus] = useState('checking');
    const [errorMessage, setErrorMessage] = useState('');
    const [amount, setAmount] = useState('10');
    const [currency, setCurrency] = useState('USD');
    const [paymentPlatform, setPaymentPlatform] = useState('');
    const [switching, setSwitching] = useState(false);
    const [result, setResult] = useState(null);
    const subscriptionRef = useRef(null);

    const runCheck = useCallback(async () => {
        setStatus('checking');
        const env = detectEnvironment();
        if (env.platform === 'mobile') {
            setStatus('mobile_unsupported');
            return;
        }
        if (env.browser !== 'chromium') {
            setStatus('browser_unsupported');
            return;
        }
        if (chainId && chainId !== SUPPORTED_CHAIN_ID) {
            setStatus('wrong_network');
            return;
        }
        const extState = await getExtensionState();
        if (extState === 'needs_install') {
            setStatus('needs_install');
            return;
        }
        if (extState === 'needs_connection') {
            setStatus('needs_connection');
            return;
        }
        setStatus('form');
    }, [chainId]);

    useEffect(() => {
        if (!open) return;
        runCheck();
    }, [open, runCheck]);

    useEffect(() => {
        if (!open) return;
        const unsub = subscribeFulfilled((res) => {
            setResult(res);
            if (res.bridge?.required && res.bridge.status === 'pending') {
                setStatus('bridge_pending');
            } else {
                setStatus('success');
            }
            onSuccess?.(res);
        });
        subscriptionRef.current = unsub;
        return () => {
            try { unsub?.(); } catch { /* noop */ }
            subscriptionRef.current = null;
        };
    }, [open, onSuccess]);

    const resetAndClose = () => {
        setResult(null);
        setErrorMessage('');
        onClose?.();
    };

    const handleInstall = () => {
        openInstallPage();
    };

    const handleRecheck = async () => {
        await runCheck();
    };

    const handleConnect = async () => {
        setStatus('checking');
        const approved = await requestConnection();
        if (approved) {
            setStatus('form');
        } else {
            setErrorMessage('Connection was not approved. You can try again.');
            setStatus('needs_connection');
        }
    };

    const handleSwitchNetwork = async () => {
        if (!walletProvider) {
            setErrorMessage('Wallet provider not available.');
            return;
        }
        setSwitching(true);
        try {
            await walletProvider.request({
                method: 'wallet_switchEthereumChain',
                params: [{ chainId: SUPPORTED_CHAIN_HEX }]
            });
        } catch (err) {
            if (err?.code === 4902) {
                try {
                    await walletProvider.request({
                        method: 'wallet_addEthereumChain',
                        params: [{
                            chainId: SUPPORTED_CHAIN_HEX,
                            chainName: 'Avalanche C-Chain',
                            nativeCurrency: { name: 'AVAX', symbol: 'AVAX', decimals: 18 },
                            rpcUrls: ['https://api.avax.network/ext/bc/C/rpc'],
                            blockExplorerUrls: ['https://snowtrace.io']
                        }]
                    });
                } catch (addErr) {
                    setErrorMessage('Could not add Avalanche network. Please switch manually in your wallet.');
                }
            } else if (err?.code !== 4001) {
                setErrorMessage('Could not switch network. Please switch manually in your wallet.');
            }
        } finally {
            setSwitching(false);
        }
    };

    const handleStart = () => {
        if (!address) {
            setErrorMessage('Wallet address missing. Please reconnect.');
            return;
        }
        const val = parseFloat(amount);
        if (!val || val < 1) {
            setErrorMessage('Enter an amount of at least 1.');
            return;
        }
        setErrorMessage('');
        try {
            startOnramp({
                referrer: 'Eavesdrop',
                referrerLogo: `${window.location.origin}/logo.svg`,
                inputCurrency: currency,
                inputAmount: String(val),
                paymentPlatform: paymentPlatform || undefined,
                toToken: PEER_AVAX_TOKEN,
                recipientAddress: address
            });
            setStatus('waiting');
        } catch (e) {
            console.error(e);
            setErrorMessage(e.message || 'Could not start the onramp.');
            setStatus('error');
        }
    };

    const copyLink = () => {
        try {
            navigator.clipboard.writeText(window.location.href);
        } catch { /* noop */ }
    };

    const openDemo = () => {
        window.open(PEER_DEMO_URL, '_blank', 'noopener,noreferrer');
    };

    const isDev = typeof import.meta !== 'undefined' && import.meta.env?.DEV;

    const renderHeader = (title, subtitle) => (
        <Box sx={{ pt: 4, px: 3, pb: 1, textAlign: 'center' }}>
            <Typography variant="h5" fontWeight="900" sx={{ mb: 1 }}>{title}</Typography>
            {subtitle && (
                <Typography variant="body2" color="text.secondary">{subtitle}</Typography>
            )}
        </Box>
    );

    const renderIconBlock = (Icon, tint = '#F4C2C2') => (
        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
            <Box
                sx={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    bgcolor: alpha(tint, 0.15),
                    border: `1px solid ${alpha(tint, 0.3)}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                }}
            >
                <Icon sx={{ fontSize: 36, color: tint }} />
            </Box>
        </Box>
    );

    const renderBody = () => {
        switch (status) {
            case 'checking':
                return (
                    <Box sx={{ py: 6, textAlign: 'center' }}>
                        <CircularProgress size={32} sx={{ color: '#F4C2C2', mb: 2 }} />
                        <Typography variant="body2" color="text.secondary">
                            Checking requirements…
                        </Typography>
                    </Box>
                );

            case 'mobile_unsupported':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(SmartphoneIcon)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Desktop only
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                            Buying crypto through Peer requires the Peer browser extension,
                            which is only available on desktop Chrome or Brave.
                        </Typography>
                        <Button
                            variant="outlined"
                            startIcon={<ContentCopyIcon />}
                            onClick={copyLink}
                            sx={{ borderRadius: 3 }}
                        >
                            Copy link to open on desktop
                        </Button>
                    </Box>
                );

            case 'browser_unsupported':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(WebIcon)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Use a Chromium browser
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            The Peer extension works on Chrome, Brave or Edge.
                            Open Eavesdrop in one of these to continue.
                        </Typography>
                    </Box>
                );

            case 'wrong_network':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(SwapHorizIcon, theme.palette.warning.main)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Switch to Avalanche
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                            Funds are delivered on <b>Avalanche mainnet</b>, but your wallet
                            is currently on <b>{getChainName(chainId)}</b>.
                        </Typography>
                        {errorMessage && (
                            <Typography variant="caption" color="error.main" sx={{ display: 'block', mb: 2 }}>
                                {errorMessage}
                            </Typography>
                        )}
                        <Button
                            variant="contained"
                            onClick={handleSwitchNetwork}
                            disabled={switching}
                            startIcon={switching ? <CircularProgress size={16} color="inherit" /> : <SwapHorizIcon />}
                            sx={{
                                borderRadius: 3,
                                bgcolor: '#F4C2C2',
                                color: '#2D1B2E',
                                fontWeight: 'bold',
                                '&:hover': { bgcolor: '#ffb6b6' }
                            }}
                        >
                            {switching ? 'Switching…' : `Switch to ${SUPPORTED_CHAIN_NAME}`}
                        </Button>
                    </Box>
                );

            case 'needs_install':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(ExtensionIcon)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Install the Peer extension
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                            Peer lets you buy AVAX with Venmo, Revolut, Wise or Cash App —
                            directly into your wallet.
                        </Typography>
                        <Stack spacing={1.5} alignItems="center">
                            <Button
                                variant="contained"
                                fullWidth
                                startIcon={<OpenInNewIcon />}
                                onClick={handleInstall}
                                sx={{
                                    borderRadius: 3,
                                    bgcolor: '#F4C2C2',
                                    color: '#2D1B2E',
                                    fontWeight: 'bold',
                                    py: 1.25,
                                    '&:hover': { bgcolor: '#ffb6b6' }
                                }}
                            >
                                Install Peer
                            </Button>
                            <Button
                                variant="text"
                                onClick={handleRecheck}
                                sx={{ color: 'text.secondary', fontSize: 13 }}
                            >
                                I've already installed it
                            </Button>
                        </Stack>
                    </Box>
                );

            case 'needs_connection':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(ExtensionIcon)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Connect Peer to Eavesdrop
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                            Authorize the Peer extension to communicate with this page.
                        </Typography>
                        {errorMessage && (
                            <Typography variant="caption" color="error.main" sx={{ display: 'block', mb: 2 }}>
                                {errorMessage}
                            </Typography>
                        )}
                        <Button
                            variant="contained"
                            onClick={handleConnect}
                            sx={{
                                borderRadius: 3,
                                bgcolor: '#F4C2C2',
                                color: '#2D1B2E',
                                fontWeight: 'bold',
                                px: 4,
                                '&:hover': { bgcolor: '#ffb6b6' }
                            }}
                        >
                            Connect
                        </Button>
                    </Box>
                );

            case 'form':
                return (
                    <Box sx={{ px: 3, pb: 1 }}>
                        <Box sx={{ textAlign: 'center', mb: 3 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                                Funds delivered to
                            </Typography>
                            <Typography variant="body2" fontFamily="monospace" sx={{
                                display: 'inline-block',
                                px: 1.5,
                                py: 0.5,
                                borderRadius: 2,
                                bgcolor: alpha(theme.palette.background.default, 0.5),
                                border: `1px solid ${alpha(theme.palette.divider, 0.2)}`
                            }}>
                                {formatAddress(address)}
                            </Typography>
                        </Box>

                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, fontWeight: 600 }}>
                            Amount
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
                            {QUICK_AMOUNTS.map((q) => (
                                <Button
                                    key={q}
                                    variant={amount === q ? 'contained' : 'outlined'}
                                    onClick={() => setAmount(q)}
                                    sx={{
                                        flex: '1 1 auto',
                                        minWidth: 70,
                                        borderRadius: 2,
                                        fontWeight: 'bold',
                                        ...(amount === q
                                            ? {
                                                bgcolor: alpha('#F4C2C2', 0.2),
                                                color: '#F4C2C2',
                                                border: `1px solid ${alpha('#F4C2C2', 0.6)}`,
                                                '&:hover': { bgcolor: alpha('#F4C2C2', 0.3) }
                                            }
                                            : {
                                                borderColor: alpha(theme.palette.divider, 0.3),
                                                color: 'text.secondary'
                                            })
                                    }}
                                >
                                    {q}
                                </Button>
                            ))}
                        </Box>
                        <Box sx={{ display: 'flex', gap: 1, mb: 2.5 }}>
                            <TextField
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                type="number"
                                size="small"
                                fullWidth
                                placeholder="Custom amount"
                                sx={{
                                    '& .MuiInputBase-root': {
                                        borderRadius: 2,
                                        bgcolor: alpha(theme.palette.background.default, 0.5)
                                    }
                                }}
                            />
                            <ToggleButtonGroup
                                value={currency}
                                exclusive
                                onChange={(_, v) => v && setCurrency(v)}
                                size="small"
                                sx={{
                                    '& .MuiToggleButton-root': {
                                        px: 1.5,
                                        borderRadius: 2,
                                        border: `1px solid ${alpha(theme.palette.divider, 0.3)}`,
                                        '&.Mui-selected': {
                                            bgcolor: alpha('#F4C2C2', 0.2),
                                            color: '#F4C2C2'
                                        }
                                    }
                                }}
                            >
                                {FIAT_CURRENCIES.map((c) => (
                                    <ToggleButton key={c} value={c}>{c}</ToggleButton>
                                ))}
                            </ToggleButtonGroup>
                        </Box>

                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, fontWeight: 600 }}>
                            Payment method (optional)
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, mb: 2.5, flexWrap: 'wrap' }}>
                            <Button
                                variant={paymentPlatform === '' ? 'contained' : 'outlined'}
                                onClick={() => setPaymentPlatform('')}
                                size="small"
                                sx={{
                                    borderRadius: 2,
                                    fontSize: 12,
                                    ...(paymentPlatform === ''
                                        ? { bgcolor: alpha('#F4C2C2', 0.2), color: '#F4C2C2', border: `1px solid ${alpha('#F4C2C2', 0.6)}` }
                                        : { borderColor: alpha(theme.palette.divider, 0.3), color: 'text.secondary' })
                                }}
                            >
                                Choose later
                            </Button>
                            {PAYMENT_PLATFORMS.map((p) => (
                                <Button
                                    key={p.id}
                                    variant={paymentPlatform === p.id ? 'contained' : 'outlined'}
                                    onClick={() => setPaymentPlatform(p.id)}
                                    size="small"
                                    sx={{
                                        borderRadius: 2,
                                        fontSize: 12,
                                        ...(paymentPlatform === p.id
                                            ? { bgcolor: alpha('#F4C2C2', 0.2), color: '#F4C2C2', border: `1px solid ${alpha('#F4C2C2', 0.6)}` }
                                            : { borderColor: alpha(theme.palette.divider, 0.3), color: 'text.secondary' })
                                    }}
                                >
                                    {p.label}
                                </Button>
                            ))}
                        </Box>

                        {errorMessage && (
                            <Typography variant="caption" color="error.main" sx={{ display: 'block', mb: 2, textAlign: 'center' }}>
                                {errorMessage}
                            </Typography>
                        )}

                        {isDev && (
                            <Box sx={{ textAlign: 'center', mt: 1 }}>
                                <Link
                                    component="button"
                                    onClick={openDemo}
                                    underline="hover"
                                    sx={{ fontSize: 11, color: 'text.disabled', display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                                >
                                    <LaunchIcon sx={{ fontSize: 12 }} />
                                    Try first on the Peer demo
                                </Link>
                            </Box>
                        )}
                    </Box>
                );

            case 'waiting':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
                            <motion.div
                                animate={{ scale: [1, 1.1, 1] }}
                                transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                            >
                                <Box
                                    sx={{
                                        width: 72,
                                        height: 72,
                                        borderRadius: '50%',
                                        bgcolor: alpha('#F4C2C2', 0.15),
                                        border: `1px solid ${alpha('#F4C2C2', 0.3)}`,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center'
                                    }}
                                >
                                    <ExtensionIcon sx={{ fontSize: 36, color: '#F4C2C2' }} />
                                </Box>
                            </motion.div>
                        </Box>
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Complete the purchase in Peer →
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            Follow the steps in the Peer side panel. Keep this window open —
                            we'll notify you as soon as AVAX arrives.
                        </Typography>
                    </Box>
                );

            case 'bridge_pending':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        <CircularProgress size={40} sx={{ color: '#F4C2C2', mb: 2 }} />
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Bridging funds
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            Your purchase is complete. AVAX is on its way through a bridge —
                            this can take a few minutes.
                        </Typography>
                        {result?.bridge?.trackingUrl && (
                            <Button
                                variant="outlined"
                                size="small"
                                endIcon={<OpenInNewIcon />}
                                onClick={() => window.open(result.bridge.trackingUrl, '_blank', 'noopener')}
                                sx={{ borderRadius: 2 }}
                            >
                                Track progress
                            </Button>
                        )}
                    </Box>
                );

            case 'success':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(CheckIcon, theme.palette.success.main)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Purchase complete
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            AVAX is landing on your wallet. You can close this window.
                        </Typography>
                    </Box>
                );

            case 'error':
                return (
                    <Box sx={{ px: 3, pb: 1, textAlign: 'center' }}>
                        {renderIconBlock(ErrorIcon, theme.palette.error.main)}
                        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1 }}>
                            Something went wrong
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            {errorMessage || 'The onramp could not be started. Please try again.'}
                        </Typography>
                        <Button
                            variant="contained"
                            onClick={handleRecheck}
                            sx={{
                                borderRadius: 3,
                                bgcolor: '#F4C2C2',
                                color: '#2D1B2E',
                                fontWeight: 'bold',
                                '&:hover': { bgcolor: '#ffb6b6' }
                            }}
                        >
                            Try again
                        </Button>
                    </Box>
                );

            default:
                return null;
        }
    };

    const renderFooter = () => {
        if (status === 'form') {
            return (
                <DialogActions sx={{ p: 3, pt: 2, justifyContent: 'center', gap: 1.5 }}>
                    <Button
                        onClick={resetAndClose}
                        variant="outlined"
                        color="inherit"
                        sx={{
                            borderRadius: 3,
                            px: 3,
                            borderColor: alpha(theme.palette.divider, 0.2),
                            color: 'text.secondary',
                            '&:hover': { borderColor: 'text.primary', color: 'text.primary' }
                        }}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleStart}
                        variant="contained"
                        sx={{
                            borderRadius: 3,
                            px: 3,
                            fontWeight: 'bold',
                            bgcolor: '#F4C2C2',
                            color: '#2D1B2E',
                            boxShadow: `0 4px 14px ${alpha('#F4C2C2', 0.4)}`,
                            '&:hover': {
                                bgcolor: '#ffb6b6',
                                boxShadow: `0 6px 20px ${alpha('#F4C2C2', 0.5)}`
                            }
                        }}
                    >
                        Start purchase
                    </Button>
                </DialogActions>
            );
        }
        if (status === 'waiting') {
            return (
                <DialogActions sx={{ p: 3, pt: 2, justifyContent: 'center' }}>
                    <Button
                        onClick={resetAndClose}
                        variant="text"
                        sx={{ color: 'text.secondary' }}
                    >
                        Close
                    </Button>
                </DialogActions>
            );
        }
        if (status === 'success' || status === 'bridge_pending') {
            return (
                <DialogActions sx={{ p: 3, pt: 2, justifyContent: 'center' }}>
                    <Button
                        onClick={resetAndClose}
                        variant="contained"
                        sx={{
                            borderRadius: 3,
                            px: 4,
                            fontWeight: 'bold',
                            bgcolor: '#F4C2C2',
                            color: '#2D1B2E',
                            '&:hover': { bgcolor: '#ffb6b6' }
                        }}
                    >
                        Done
                    </Button>
                </DialogActions>
            );
        }
        return <Box sx={{ pb: 3 }} />;
    };

    const titleByStatus = {
        checking: 'Add funds',
        mobile_unsupported: 'Add funds',
        browser_unsupported: 'Add funds',
        wrong_network: 'Add funds',
        needs_install: 'Add funds',
        needs_connection: 'Add funds',
        form: 'Buy AVAX with fiat',
        waiting: 'Waiting for payment…',
        bridge_pending: 'Bridging',
        success: 'All set',
        error: 'Add funds'
    };

    const subtitleByStatus = {
        form: 'Powered by Peer — pay with Venmo, Revolut, Wise or Cash App.'
    };

    return (
        <Dialog
            open={open}
            onClose={resetAndClose}
            PaperProps={{
                sx: {
                    borderRadius: 3,
                    bgcolor: alpha(theme.palette.background.paper, 0.9),
                    backdropFilter: 'blur(20px)',
                    border: `1px solid ${alpha(theme.palette.divider, 0.1)}`,
                    boxShadow: `0 24px 48px ${alpha(theme.palette.common.black, 0.5)}`,
                    backgroundImage: 'none',
                    maxWidth: 440,
                    width: '100%',
                    m: 2
                }
            }}
            BackdropProps={{
                sx: {
                    backdropFilter: 'blur(4px)',
                    bgcolor: alpha(theme.palette.background.default, 0.7)
                }
            }}
        >
            <Box sx={{ position: 'relative' }}>
                <IconButton
                    onClick={resetAndClose}
                    sx={{ position: 'absolute', top: 8, right: 8, color: 'text.secondary', zIndex: 1 }}
                    size="small"
                >
                    <CloseIcon fontSize="small" />
                </IconButton>
            </Box>
            {renderHeader(titleByStatus[status], subtitleByStatus[status])}
            <DialogContent sx={{ px: 0, pb: 1 }}>
                {renderBody()}
            </DialogContent>
            {renderFooter()}
        </Dialog>
    );
};

export default OnrampDialog;
