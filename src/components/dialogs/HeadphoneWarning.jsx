import React, { useState, useEffect } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, FormControlLabel, Checkbox, Box } from '@mui/material';
import HeadphonesIcon from '@mui/icons-material/Headphones';

const HeadphoneWarning = ({ open, onClose }) => {
    const [dontShowAgain, setDontShowAgain] = useState(false);

    const handleClose = () => {
        if (dontShowAgain) {
            localStorage.setItem('eavesdrop_suppress_headphone_warning', 'true');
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
                    bgcolor: 'primary.main',
                    borderRadius: '50%',
                    p: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'primary.contrastText'
                }}>
                    <HeadphonesIcon fontSize="small" />
                </Box>
                <Typography variant="h6" fontWeight={800}>Use Headphones</Typography>
            </DialogTitle>
            <DialogContent sx={{ px: 3 }}>
                <Typography variant="body2" color="text.secondary" paragraph sx={{ lineHeight: 1.6 }}>
                    For the best audio experience and to prevent echo or feedback loops,
                    please use headphones while speaking.
                </Typography>

                <Box sx={{ mt: 1, p: 1.5, bgcolor: 'rgba(255,255,255,0.03)', borderRadius: 2 }}>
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
                        sx={{ mr: 0, ml: 0.5 }}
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

export default HeadphoneWarning;
