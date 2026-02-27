import React from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, Box } from '@mui/material';
import { Info as InfoIcon, AccessTime as TimeIcon, Verified as VerifiedIcon, DeleteForever as DeleteIcon } from '@mui/icons-material';

const PersistenceInfoDialog = ({ open, onClose }) => {
    return (
        <Dialog
            open={open}
            onClose={onClose}
            fullWidth
            maxWidth="sm"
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
                    <InfoIcon fontSize="small" />
                </Box>
                <Typography variant="h6" fontWeight={800}>Room Persistence Info</Typography>
            </DialogTitle>
            <DialogContent sx={{ px: 3 }}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, py: 1 }}>

                    {/* Expiry Warning */}
                    <Box sx={{ display: 'flex', gap: 2, p: 2, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.02)' }}>
                        <TimeIcon color="warning" sx={{ fontSize: 28, mt: 0.5 }} />
                        <Box>
                            <Typography variant="subtitle2" fontWeight={700} gutterBottom sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                7-Day Expiry
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                                By default, this room is ephemeral and it will stay active for <strong>7 days</strong>.
                                After that, all data such as messages and participants information will be automatically deleted.
                            </Typography>
                        </Box>
                    </Box>

                    {/* Persistence Solution */}
                    <Box sx={{ display: 'flex', gap: 2, p: 2, borderRadius: 2, bgcolor: 'rgba(76, 175, 80, 0.08)' }}>
                        <VerifiedIcon color="success" sx={{ fontSize: 28, mt: 0.5 }} />
                        <Box>
                            <Typography variant="subtitle2" fontWeight={700} gutterBottom sx={{ textTransform: 'uppercase', letterSpacing: '0.05em', color: 'success.light' }}>
                                Make it Permanent
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                                To make this room <strong>permanent</strong>, simply receive any Tip (even 0.001 AVAX).
                                Once a tip is confirmed, the 7-day timer is removed forever.
                            </Typography>
                        </Box>
                    </Box>

                    {/* Manual Close */}
                    <Box sx={{ display: 'flex', gap: 2, p: 2, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.02)' }}>
                        <DeleteIcon color="error" sx={{ fontSize: 28, mt: 0.5 }} />
                        <Box>
                            <Typography variant="subtitle2" fontWeight={700} gutterBottom sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Manual Close
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                                You can always manually close the room and withdraw collected tips at any time.
                            </Typography>
                        </Box>
                    </Box>

                </Box>
            </DialogContent>
            <DialogActions sx={{ p: 3 }}>
                <Button
                    onClick={onClose}
                    variant="contained"
                    color="primary"
                    size="large"
                    sx={{ borderRadius: 2, px: 4, fontWeight: 700 }}
                >
                    Got it
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default PersistenceInfoDialog;
