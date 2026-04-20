import React, { useState } from 'react';
import {
    Box,
    Button,
    Typography,
    TextField,
    CircularProgress,
    Chip,
    Paper,
    IconButton,
    Slide,
    Backdrop,
    Divider
} from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import { Close as CloseIcon, Wallet as WalletIcon } from '@mui/icons-material';
import { motion, AnimatePresence } from 'framer-motion';
import { formatAddress } from '../utils/format';
import AddFundsButton from './AddFundsButton';
import { useAvaxBalance } from '../utils/useAvaxBalance';

const QUICK_TIP_AMOUNTS = ['0.1', '0.5', '1.0'];

const TippingBottomSheet = ({
    open,
    onClose,
    roomTips,
    customAmount,
    setCustomAmount,
    isTipping,
    txStatus,
    linkedWallet,
    onConnectWallet,
    onSendTip
}) => {
    const theme = useTheme();
    const [expanded, setExpanded] = useState(false);
    const { balanceAvax, isZero, refresh: refreshBalance } = useAvaxBalance();
    const hasInsufficientBalance = linkedWallet && balanceAvax != null && balanceAvax < 0.001;

    const handleSend = (amount) => {
        onSendTip(amount);
    };

    return (
        <>
            {/* Backdrop */}
            <Backdrop
                open={open}
                onClick={onClose}
                sx={{
                    zIndex: 1300,
                    backdropFilter: 'blur(4px)',
                    bgcolor: alpha(theme.palette.background.default, 0.7),
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
            />

            {/* Bottom Sheet */}
            <Slide direction="up" in={open} mountOnEnter unmountOnExit>
                <Paper
                    elevation={24}
                    sx={{
                        position: 'fixed',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        zIndex: 1400,
                        borderTopLeftRadius: 24,
                        borderTopRightRadius: 24,
                        maxWidth: { xs: '100%', sm: 500 },
                        margin: { xs: 0, sm: '0 auto' },
                        // Updated Styles start
                        bgcolor: alpha(theme.palette.background.paper, 0.9),
                        backdropFilter: 'blur(20px)',
                        border: `1px solid ${alpha(theme.palette.divider, 0.1)}`,
                        borderBottom: 'none', // Sheet doesn't need bottom border
                        backgroundImage: 'none',
                        // Updated Styles end
                        boxShadow: `0 -10px 40px ${alpha(theme.palette.common.black, 0.5)}`, // Adjusted shadow for bottom sheet
                        pb: 'env(safe-area-inset-bottom)', // iOS safe area
                        maxHeight: '80vh',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column'
                    }}
                >
                    {/* Drag Handle */}
                    <Box
                        sx={{
                            pt: 1.5,
                            pb: 1,
                            display: 'flex',
                            justifyContent: 'center',
                            cursor: 'pointer'
                        }}
                        onClick={onClose}
                    >
                        <Box
                            sx={{
                                width: 40,
                                height: 4,
                                borderRadius: 2,
                                bgcolor: alpha(theme.palette.text.primary, 0.3),
                                transition: 'all 0.2s'
                            }}
                        />
                    </Box>

                    {/* Header */}
                    <Box sx={{ px: 3, pb: 2, pt: 1 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <Box
                                    component="img"
                                    src="/avax.svg"
                                    sx={{
                                        width: 32,
                                        height: 32,
                                        filter: 'drop-shadow(0 0 8px rgba(232,65,66,0.5))'
                                    }}
                                />
                                <Box>
                                    <Typography variant="h6" fontWeight="bold" sx={{ lineHeight: 1.2 }}>
                                        {parseFloat(roomTips.total).toFixed(3)} AVAX
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                                        {roomTips.topTippers[0]
                                            ? `Top: ${formatAddress(roomTips.topTippers[0].username)}`
                                            : 'No tips yet'}
                                    </Typography>
                                </Box>
                            </Box>
                            <IconButton size="small" onClick={onClose} sx={{ color: 'text.secondary' }}>
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </Box>

                        {/* Quick Tip Buttons */}
                        {linkedWallet && (
                            <Box sx={{ mb: 2 }}>
                                <Typography variant="caption" color="text.secondary" sx={{ mb: 1, display: 'block', fontWeight: 600 }}>
                                    Quick Tip
                                </Typography>
                                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                                    {QUICK_TIP_AMOUNTS.map((amt) => (
                                        <Chip
                                            key={amt}
                                            label={`${amt} AVAX`}
                                            onClick={() => handleSend(amt)}
                                            disabled={isTipping}
                                            clickable
                                            sx={{
                                                flex: '1 1 auto',
                                                minWidth: 90,
                                                height: 40,
                                                borderRadius: 3,
                                                fontWeight: 'bold',
                                                fontSize: 13,
                                                bgcolor: alpha('#F4C2C2', 0.15),
                                                border: `2px solid ${alpha('#F4C2C2', 0.4)}`,
                                                color: '#F4C2C2',
                                                transition: 'all 0.2s',
                                                '&:hover': {
                                                    bgcolor: alpha('#F4C2C2', 0.25),
                                                    border: `2px solid ${alpha('#F4C2C2', 0.6)}`,
                                                    transform: 'translateY(-2px)',
                                                    boxShadow: `0 4px 12px ${alpha('#E84142', 0.3)}`
                                                },
                                                '&:active': {
                                                    transform: 'translateY(0px)'
                                                }
                                            }}
                                        />
                                    ))}
                                </Box>
                            </Box>
                        )}

                        {/* Custom Amount */}
                        {linkedWallet && (
                            <Box>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1 }}>
                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                                        Custom Amount
                                    </Typography>
                                    {balanceAvax != null && (
                                        <Typography variant="caption" sx={{ fontSize: 11, color: isZero ? 'warning.main' : 'text.disabled' }}>
                                            Balance: {balanceAvax.toFixed(3)} AVAX
                                        </Typography>
                                    )}
                                </Box>
                                <Box sx={{ display: 'flex', gap: 1.5 }}>
                                    <TextField
                                        placeholder="0.1"
                                        value={customAmount}
                                        onChange={(e) => setCustomAmount(e.target.value)}
                                        type="number"
                                        size="small"
                                        disabled={isTipping}
                                        fullWidth
                                        sx={{
                                            '& .MuiInputBase-root': {
                                                height: 44,
                                                fontSize: 14,
                                                borderRadius: 3,
                                                bgcolor: alpha(theme.palette.background.default, 0.5)
                                            },
                                            '& fieldset': {
                                                borderColor: alpha(theme.palette.divider, 0.3)
                                            }
                                        }}
                                        onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                                        InputProps={{
                                            endAdornment: (
                                                <Typography variant="caption" sx={{ color: 'text.secondary', mr: 1 }}>
                                                    AVAX
                                                </Typography>
                                            )
                                        }}
                                    />
                                    <Button
                                        variant="contained"
                                        onClick={() => handleSend()}
                                        disabled={isTipping || !customAmount || parseFloat(customAmount) < 0.001}
                                        sx={{
                                            minWidth: 100,
                                            height: 44,
                                            borderRadius: 3,
                                            fontSize: 14,
                                            fontWeight: 'bold',
                                            bgcolor: '#E84142',
                                            color: 'white',
                                            boxShadow: `0 4px 14px ${alpha('#E84142', 0.4)}`,
                                            '&:hover': {
                                                bgcolor: '#d63031',
                                                transform: 'translateY(-2px)',
                                                boxShadow: `0 6px 20px ${alpha('#E84142', 0.5)}`
                                            },
                                            '&:active': {
                                                transform: 'translateY(0px)'
                                            },
                                            transition: 'all 0.2s'
                                        }}
                                    >
                                        {isTipping ? <CircularProgress size={20} color="inherit" /> : 'Send'}
                                    </Button>
                                </Box>
                                {hasInsufficientBalance ? (
                                    <Box
                                        sx={{
                                            mt: 2,
                                            p: 1.5,
                                            borderRadius: 2,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 1,
                                            bgcolor: alpha('#F4C2C2', 0.1),
                                            border: `1px solid ${alpha('#F4C2C2', 0.3)}`
                                        }}
                                    >
                                        <Typography variant="caption" sx={{ color: 'text.primary', fontSize: 12 }}>
                                            You don't have enough AVAX to tip.
                                        </Typography>
                                        <AddFundsButton variant="link" label="Add funds" onSuccess={refreshBalance} />
                                    </Box>
                                ) : (
                                    <Box sx={{ mt: 1.5, textAlign: 'center' }}>
                                        <Typography variant="caption" color="text.disabled" sx={{ fontSize: 11 }}>
                                            Need more AVAX? <AddFundsButton variant="link" label="Add funds" onSuccess={refreshBalance} />
                                        </Typography>
                                    </Box>
                                )}
                            </Box>
                        )}

                        {/* Connect Wallet CTA */}
                        {!linkedWallet && (
                            <Box sx={{ textAlign: 'center', py: 3 }}>
                                <WalletIcon sx={{ fontSize: 48, color: 'text.secondary', mb: 2, opacity: 0.5 }} />
                                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                                    Connect your wallet to send tips
                                </Typography>
                                <Button
                                    variant="contained"
                                    startIcon={<WalletIcon />}
                                    onClick={onConnectWallet}
                                    sx={{
                                        borderRadius: 3,
                                        px: 4,
                                        py: 1.5,
                                        fontWeight: 'bold',
                                        bgcolor: '#F4C2C2',
                                        color: '#2D1B2E',
                                        boxShadow: `0 4px 14px ${alpha('#F4C2C2', 0.4)}`,
                                        '&:hover': {
                                            bgcolor: '#ffb6b6',
                                            transform: 'translateY(-2px)',
                                            boxShadow: `0 6px 20px ${alpha('#F4C2C2', 0.5)}`
                                        }
                                    }}
                                >
                                    Connect Wallet
                                </Button>
                            </Box>
                        )}

                        {/* Status Messages */}
                        <AnimatePresence>
                            {txStatus && (
                                <motion.div
                                    initial={{ opacity: 0, y: -10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -10 }}
                                >
                                    <Box
                                        sx={{
                                            mt: 2,
                                            p: 1.5,
                                            borderRadius: 2,
                                            textAlign: 'center',
                                            bgcolor:
                                                txStatus === 'success'
                                                    ? alpha(theme.palette.success.main, 0.15)
                                                    : txStatus === 'error'
                                                        ? alpha(theme.palette.error.main, 0.15)
                                                        : alpha(theme.palette.warning.main, 0.15),
                                            border: `1px solid ${txStatus === 'success'
                                                ? alpha(theme.palette.success.main, 0.3)
                                                : txStatus === 'error'
                                                    ? alpha(theme.palette.error.main, 0.3)
                                                    : alpha(theme.palette.warning.main, 0.3)
                                                }`
                                        }}
                                    >
                                        <Typography
                                            variant="body2"
                                            fontWeight="bold"
                                            sx={{
                                                color:
                                                    txStatus === 'success'
                                                        ? 'success.main'
                                                        : txStatus === 'error'
                                                            ? 'error.main'
                                                            : 'warning.main'
                                            }}
                                        >
                                            {txStatus === 'pending' && '⏳ Confirm in wallet...'}
                                            {txStatus === 'success' && '🎉 Tip sent successfully!'}
                                            {txStatus === 'error' && '❌ Failed to send tip'}
                                        </Typography>
                                    </Box>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Recent Tips (Optional - when expanded) */}
                        {expanded && roomTips.recentTips?.length > 0 && (
                            <Box sx={{ mt: 2 }}>
                                <Divider sx={{ my: 2 }} />
                                <Typography variant="caption" color="text.secondary" sx={{ mb: 1, display: 'block', fontWeight: 600 }}>
                                    Recent Activity
                                </Typography>
                                {roomTips.recentTips.slice(0, 3).map((tip, idx) => (
                                    <Box
                                        key={idx}
                                        sx={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            py: 1,
                                            borderBottom: idx < 2 ? `1px solid ${alpha(theme.palette.divider, 0.1)}` : 'none'
                                        }}
                                    >
                                        <Typography variant="body2" fontWeight="600">
                                            {formatAddress(tip.tipper) || 'Anonymous'}
                                        </Typography>
                                        <Typography variant="body2" color="primary" fontWeight="bold">
                                            {tip.amount} AVAX
                                        </Typography>
                                    </Box>
                                ))}
                            </Box>
                        )}
                    </Box>
                </Paper>
            </Slide>
        </>
    );
};

export default TippingBottomSheet;
