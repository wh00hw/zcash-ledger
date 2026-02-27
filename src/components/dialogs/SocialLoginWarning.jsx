import React, { useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, FormControlLabel, Checkbox, Box } from '@mui/material';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';

const SocialLoginWarning = ({ open, onClose }) => {
    const [dontShowAgain, setDontShowAgain] = useState(false);

    const handleClose = () => {
        if (dontShowAgain) {
            localStorage.setItem('eavesdrop_suppress_social_warning', 'true');
        }
        onClose();
    };

    return (
        <Dialog
            open={open}
            onClose={handleClose}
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
                    bgcolor: 'warning.main',
                    borderRadius: '50%',
                    p: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'warning.contrastText'
                }}>
                    <InfoOutlinedIcon fontSize="small" />
                </Box>
                <Typography variant="h6" fontWeight={800}>Tipping Disabled</Typography>
            </DialogTitle>
            <DialogContent sx={{ px: 3 }}>
                <Typography variant="body2" color="text.secondary" paragraph>
                    You're logged in with a social account which uses an embedded wallet.
                </Typography>

                <Box sx={{ bgcolor: 'rgba(255,255,255,0.03)', p: 2, borderRadius: 2, mb: 2 }}>
                    <Typography variant="body2" color="text.secondary" paragraph sx={{ mb: 1 }}>
                        With social login, you <strong>cannot</strong>:
                    </Typography>

                    <Box component="ul" sx={{ pl: 2, mt: 0, mb: 0, color: 'text.secondary' }}>
                        <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                            Send tips to room creators
                        </Typography>
                        <Typography component="li" variant="body2">
                            Receive tips when hosting a room
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{
                    bgcolor: 'rgba(255, 152, 0, 0.1)',
                    borderRadius: 2,
                    p: 1.5,
                    display: 'flex',
                    alignItems: 'start',
                    gap: 1.5
                }}>
                    <AccountBalanceWalletIcon sx={{ color: 'warning.main', fontSize: 20, mt: 0.2 }} />
                    <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                        To enable tipping, please logout and login using a Web3 wallet (like MetaMask or Rabby).
                    </Typography>
                </Box>

                <Box sx={{ mt: 2, pl: 0.5 }}>
                    <FormControlLabel
                        control={
                            <Checkbox
                                checked={dontShowAgain}
                                onChange={(e) => setDontShowAgain(e.target.checked)}
                                size="small"
                                sx={{ color: 'text.secondary', '&.Mui-checked': { color: 'primary.main' } }}
                            />
                        }
                        label={<Typography variant="body2" color="text.secondary">Don't show this again</Typography>}
                    />
                </Box>
            </DialogContent>
            <DialogActions sx={{ p: 3 }}>
                <Button
                    onClick={handleClose}
                    variant="contained"
                    fullWidth
                    size="large"
                    sx={{ borderRadius: 2, fontWeight: 700 }}
                >
                    Got it
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default SocialLoginWarning;
