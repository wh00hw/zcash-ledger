import React, { useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, FormControlLabel, Checkbox, Box, useTheme, useMediaQuery, Divider } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import MoreVertIcon from '@mui/icons-material/MoreVert';

const CreatorLeaveWarning = ({ open, onClose, onLeave, onWithdraw }) => {
    const [dontShowAgain, setDontShowAgain] = useState(false);
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

    const handleLeave = () => {
        if (dontShowAgain) {
            localStorage.setItem('eavesdrop_suppress_creator_leave_warning', 'true');
        }
        onLeave();
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            maxWidth="xs"
            fullWidth
            PaperProps={{
                sx: {
                    borderRadius: 3,
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    backgroundImage: 'none',
                    bgcolor: 'background.paper',
                    boxShadow: '0 24px 48px rgba(0,0,0,0.5)'
                }
            }}
        >
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 3, pb: 1 }}>
                <Box sx={{
                    bgcolor: 'warning.light', // Keep warning color
                    borderRadius: '50%',
                    p: 1.2,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 12px rgba(255, 152, 0, 0.2)'
                }}>
                    <WarningAmberIcon sx={{ color: 'warning.dark', fontSize: 28 }} />
                </Box>
                <Typography variant="h6" fontWeight={800}>Unclaimed Tips!</Typography>
            </DialogTitle>
            <DialogContent sx={{ px: 3 }}>
                <Typography variant="body2" color="text.secondary" paragraph>
                    You are leaving the room, but there are unclaimed tips in the contract.
                </Typography>

                <Divider sx={{ my: 2, borderColor: 'rgba(255,255,255,0.08)' }} />

                <Box sx={{ mb: 3 }}>
                    <Typography variant="subtitle2" gutterBottom fontWeight={700} color="primary.main" sx={{ mb: 1.5, textTransform: 'uppercase', fontSize: '0.75rem', letterSpacing: '0.05em' }}>
                        How to Withdraw
                    </Typography>

                    <Typography variant="body2" color="text.secondary" paragraph sx={{ lineHeight: 1.6 }}>
                        To close the room and withdraw funds:
                    </Typography>

                    <Box sx={{ pl: 0, bgcolor: 'rgba(255,255,255,0.02)', p: 2, borderRadius: 2 }}>
                        {isMobile ? (
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                    <Box sx={{ width: 24, height: 24, borderRadius: '50%', bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center', typography: 'caption', fontWeight: 'bold' }}>1</Box>
                                    <Typography variant="body2">Tap the <strong>Menu</strong> icon</Typography>
                                    <MoreVertIcon fontSize="small" color="action" />
                                </Box>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                    <Box sx={{ width: 24, height: 24, borderRadius: '50%', bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center', typography: 'caption', fontWeight: 'bold' }}>2</Box>
                                    <Typography variant="body2">Select option:</Typography>
                                    <Box sx={{
                                        display: 'inline-flex', alignItems: 'center', gap: 0.5,
                                        color: 'error.light', fontWeight: 600,
                                        border: '1px solid', borderColor: 'error.dark',
                                        bgcolor: 'rgba(211, 47, 47, 0.05)', px: 1, py: 0.25, borderRadius: 1,
                                        fontSize: '0.8rem'
                                    }}>
                                        <PowerSettingsNewIcon sx={{ fontSize: 16 }} /> End Room
                                    </Box>
                                </Box>
                            </Box>
                        ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <PowerSettingsNewIcon color="error" />
                                <Typography variant="body2">
                                    Click the <strong>End Room</strong> button in the header.
                                </Typography>
                            </Box>
                        )}
                    </Box>
                </Box>

                <Typography variant="caption" display="block" color="text.secondary" sx={{ fontStyle: 'italic', mb: 1, textAlign: 'center', opacity: 0.7 }}>
                    Leaving now will keep the room active and funds in the pool.
                </Typography>

                <Box sx={{ mt: 1, display: 'flex', justifyContent: 'center' }}>
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={dontShowAgain}
                                onChange={(e) => setDontShowAgain(e.target.checked)}
                                size="small"
                                sx={{ color: 'text.secondary', '&.Mui-checked': { color: 'primary.main' } }}
                            />
                        }
                        label={<Typography variant="caption" color="text.secondary">Don't show this again</Typography>}
                    />
                </Box>
            </DialogContent>
            <DialogActions sx={{ p: 3, pt: 0, flexDirection: 'column', gap: 1.5 }}>
                <Button
                    onClick={onClose}
                    variant="contained"
                    fullWidth
                    size="large"
                    color="primary"
                    startIcon={<AccountBalanceWalletIcon />}
                    sx={{ borderRadius: 2, py: 1.5, fontWeight: 800, fontSize: '0.95rem', boxShadow: '0 4px 14px rgba(244, 194, 194, 0.25)' }}
                >
                    Go Back & Withdraw
                </Button>
                <Button
                    onClick={handleLeave}
                    color="inherit"
                    fullWidth
                    sx={{ color: 'text.secondary', textTransform: 'none', borderRadius: 2 }}
                >
                    Leave without withdrawing
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default CreatorLeaveWarning;
