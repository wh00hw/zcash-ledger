import React from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, TextField } from '@mui/material';

const CreateRoomDialog = ({ open, onClose, isCreating, error, roomName, setRoomName, onCreate }) => {
    return (
        <Dialog
            open={open}
            onClose={onClose}
            fullWidth
            maxWidth="xs"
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
            <DialogTitle sx={{ p: 3, pb: 1, fontWeight: 800 }}>Create New Room</DialogTitle>
            <DialogContent sx={{ px: 3 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    You will enter as the SPEAKER.
                </Typography>

                {error && (
                    <Typography variant="body2" color="error" sx={{ mb: 2, fontWeight: 'bold' }}>
                        {error}
                    </Typography>
                )}

                <TextField
                    autoFocus
                    margin="dense"
                    label="Room Name"
                    fullWidth
                    value={roomName}
                    onChange={e => setRoomName(e.target.value)}
                    variant="outlined"
                    disabled={isCreating}
                    sx={{
                        '& .MuiOutlinedInput-root': {
                            borderRadius: 2
                        }
                    }}
                />
            </DialogContent>
            <DialogActions sx={{ p: 3, pt: 1 }}>
                <Button
                    onClick={onClose}
                    color="inherit"
                    disabled={isCreating}
                    sx={{ borderRadius: 2, color: 'text.secondary', fontWeight: 600 }}
                >
                    Cancel
                </Button>
                <Button
                    onClick={onCreate}
                    variant="contained"
                    color="primary"
                    disabled={isCreating}
                    sx={{ borderRadius: 2, px: 3, fontWeight: 700 }}
                >
                    {isCreating ? 'Accessing Mic...' : 'Create & Join'}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

export default CreateRoomDialog;
