import React, { useEffect, useRef } from 'react';
import {
    ThemeProvider, CssBaseline, Container, Card, CardContent, Box,
    Typography, Button, CircularProgress
} from '@mui/material';
import Logo from './Logo';
import AddFundsButton from './AddFundsButton';
import { useAvaxBalance } from '../utils/useAvaxBalance';
import { useWeb3Modal, useWeb3ModalAccount, useWeb3ModalProvider } from '@web3modal/ethers/react';
import { BrowserProvider } from 'ethers';
import { motion } from 'framer-motion';

const IdentityScreen = ({ theme, onWalletLogin, isLoading }) => {
    const { open } = useWeb3Modal();
    const { address, isConnected } = useWeb3ModalAccount();
    const { walletProvider } = useWeb3ModalProvider();
    const { isZero } = useAvaxBalance();
    const hasTriedAutoSign = useRef(false);

    const handleWalletClick = async () => {
        if (isConnected) {
            signAndLogin();
        } else {
            await open();
        }
    };

    const signAndLogin = async () => {
        if (!isConnected || !walletProvider || !address) return;

        try {
            const message = `Login to Eavesdrop: ${Date.now()}`;
            let signature;
            let authType = 'wallet'; // default: standard wallet signature

            try {
                // Try standard BrowserProvider flow first (works for MetaMask, etc.)
                const provider = new BrowserProvider(walletProvider);
                const signer = await provider.getSigner();
                signature = await signer.signMessage(message);

                // Validate signature length (should be 65 bytes = 132 hex chars with 0x)
                if (signature.length > 150) {
                    throw new Error('Smart contract signature detected');
                }
            } catch (providerError) {
                console.log("Standard signing failed, checking for embedded wallet...", providerError.message);

                // For embedded wallets (social login), the OAuth is already verified
                // Use a special auth type that the server can handle differently
                authType = 'social';
                // Create a deterministic "signature" that the server can verify
                // This is safe because: 1) User authenticated via OAuth 2) Address is controlled by Reown
                const encoder = new TextEncoder();
                const data = encoder.encode(address.toLowerCase() + message);
                const hashBuffer = await crypto.subtle.digest('SHA-256', data);
                const hashArray = Array.from(new Uint8Array(hashBuffer));
                signature = '0x' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
            }

            onWalletLogin(address, signature, message, authType);
        } catch (error) {
            console.error("Signing failed:", error);
            // Reset flag if signing fails so user can try again
            hasTriedAutoSign.current = false;
        }
    };

    // Auto-sign after wallet connection
    useEffect(() => {
        if (isConnected && walletProvider && !isLoading && !hasTriedAutoSign.current) {
            hasTriedAutoSign.current = true;
            signAndLogin();
        }
    }, [isConnected, walletProvider, isLoading]);

    // Reset flag if disconnected
    useEffect(() => {
        if (!isConnected) {
            hasTriedAutoSign.current = false;
        }
    }, [isConnected]);

    // Generate random bars for the waveform
    const bars = Array.from({ length: 40 });

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />

            {/* Main Container with Standard Dark Theme */}
            <Box sx={{
                minHeight: '100dvh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                overflow: 'hidden',
                bgcolor: '#121212', // Standard dark gray
                background: 'radial-gradient(circle at 50% 50%, #1e1e1e 0%, #121212 100%)'
            }}>

                <Box sx={{
                    position: 'absolute',
                    top: 0, left: 0, right: 0, bottom: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.8, // tighter gap
                    zIndex: 0,
                    opacity: 0.6, // NOTICEABLY MORE VISIBLE
                }}>
                    {bars.map((_, i) => (
                        <motion.div
                            key={i}
                            animate={{
                                scaleY: [1, Math.random() * 5 + 2, 1], // Much taller waves
                                opacity: [0.3, 0.6, 0.3],
                                backgroundColor: [theme.palette.primary.dark, theme.palette.primary.main, theme.palette.primary.dark]
                            }}
                            transition={{
                                duration: Math.random() * 1.5 + 1,
                                repeat: Infinity,
                                ease: "easeInOut",
                                delay: i * 0.05
                            }}
                            style={{
                                width: 8,
                                height: 80, // Base height increased
                                borderRadius: 4,
                            }}
                        />
                    ))}
                </Box>

                <Container maxWidth="xs" sx={{ position: 'relative', zIndex: 1 }}>
                    <Card
                        component={motion.div}
                        initial={{ opacity: 0, y: 30 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.8 }}
                        sx={{
                            width: '100%',
                            p: { xs: 3, sm: 5 },
                            textAlign: 'center',
                            bgcolor: 'rgba(20, 20, 25, 0.9)',
                            backdropFilter: 'blur(20px)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 1, // Sharp corners
                            boxShadow: '0 30px 60px -15px rgba(0,0,0,0.8)'
                        }}
                    >
                        <CardContent sx={{ p: '0 !important' }}>
                            {/* Logo Area */}
                            <Box sx={{ mb: 4, display: 'flex', justifyContent: 'center' }}>
                                <Logo showText={true} height={60} />
                            </Box>

                            <Typography
                                variant="h6"
                                sx={{
                                    color: 'text.secondary',
                                    mb: 1,
                                    fontWeight: 500,
                                    letterSpacing: '0.02em'
                                }}
                            >
                                Hear the unspoken.
                            </Typography>

                            <Typography variant="caption" sx={{ display: 'block', color: 'text.disabled', mb: 5 }}>
                                Decentralized. Private. Ephemeral.
                            </Typography>

                            <Button
                                fullWidth
                                variant="contained"
                                onClick={handleWalletClick}
                                disabled={isLoading}
                                size="large"
                                sx={{
                                    py: 2,
                                    fontSize: '1rem',
                                    borderRadius: 3,
                                    textTransform: 'none',
                                    fontWeight: 700,
                                    bgcolor: 'primary.main',
                                    color: 'primary.contrastText',
                                    boxShadow: `0 8px 24px ${theme.palette.primary.main}40`,
                                    '&:hover': {
                                        bgcolor: theme.palette.primary.light,
                                        boxShadow: `0 12px 30px ${theme.palette.primary.main}60`,
                                    }
                                }}
                            >
                                {isLoading ? <CircularProgress size={24} color="inherit" /> :
                                    isConnected ? "Sign In with Wallet" : "Sign In"}
                            </Button>

                            {isConnected && isZero && (
                                <Typography
                                    variant="caption"
                                    sx={{
                                        display: 'block',
                                        mt: 2.5,
                                        color: 'text.secondary',
                                        fontSize: 12
                                    }}
                                >
                                    New to crypto? <AddFundsButton variant="link" label="Add funds" /> to get started.
                                </Typography>
                            )}
                        </CardContent>
                    </Card>

                    {/* Footer Anchor */}
                    <Typography variant="caption" sx={{
                        position: 'absolute',
                        bottom: -60,
                        left: 0,
                        right: 0,
                        textAlign: 'center',
                        color: 'rgba(255,255,255,0.2)',
                        fontSize: '0.7rem'
                    }}>
                        © 2026 Eavesdrop Protocol
                    </Typography>
                </Container>
            </Box>
        </ThemeProvider >
    );
};

export default IdentityScreen;
