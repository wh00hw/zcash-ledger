import React, { useState } from 'react';
import { Box, Typography, Slider, Button, Stack, Paper, IconButton, Divider, Tooltip, Snackbar, Alert } from '@mui/material';
import MicIcon from '@mui/icons-material/Mic';
import MicOffIcon from '@mui/icons-material/MicOff';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import DeleteIcon from '@mui/icons-material/Delete';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver';
import TuneIcon from '@mui/icons-material/Tune';
import CloseIcon from '@mui/icons-material/Close';
import HearingIcon from '@mui/icons-material/Hearing';

import { formatAddress } from '../../utils/format';

const RoomControls = ({
    pitch,
    onUpdatePitch,
    isMuted,
    onToggleMute,
    isCreator,
    isVoiceTest,
    onToggleVoiceTest,
    onCopyInvite,
    onDeleteRoom,
    activeSpeakers,
    socketId,
    myUserId,
    onKickSpeaker
}) => {
    const [privacyWarning, setPrivacyWarning] = useState(false);

    const handlePitchChange = (e, newValue) => {
        // Privacy Guard: Prevent specific ranges close to natural voice
        if (newValue >= -1 && newValue <= 1) {
            setPrivacyWarning(true);
            return; // Reject change
        }
        onUpdatePitch(e, newValue);
    };

    return (
        <Paper
            elevation={0}
            square
            sx={{
                bgcolor: 'background.paper',
                borderBottom: '1px solid',
                borderColor: 'divider',
                p: 1.5,
                zIndex: 9
            }}
        >
            <Snackbar
                open={privacyWarning}
                autoHideDuration={3000}
                onClose={() => setPrivacyWarning(false)}
                anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
            >
                <Alert severity="warning" variant="filled" onClose={() => setPrivacyWarning(false)}>
                    Pitch between -1 and +1 is disabled to ensure your privacy.
                </Alert>
            </Snackbar>

            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>

                {/* LEFT: AUDIO CONTROLS */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flex: 1 }}>

                    {/* MUTE TOGGLE */}
                    <Tooltip title={isMuted ? "Unmute" : "Mute"}>
                        <IconButton
                            onClick={onToggleMute}
                            color={isMuted ? "error" : "success"}
                            sx={{ border: '1px solid', borderColor: isMuted ? 'error.main' : 'success.main' }}
                        >
                            {isMuted ? <MicOffIcon /> : <MicIcon />}
                        </IconButton>
                    </Tooltip>

                    {/* VOICE TEST */}
                    <Tooltip title={isVoiceTest ? "Stop Test" : "Test Voice"}>
                        <IconButton
                            onClick={onToggleVoiceTest}
                            color={isVoiceTest ? "warning" : "default"}
                            sx={{ border: '1px solid', borderColor: isVoiceTest ? 'warning.main' : 'divider' }}
                        >
                            <HearingIcon />
                        </IconButton>
                    </Tooltip>

                    <Divider orientation="vertical" flexItem sx={{ mx: 1, height: 24, alignSelf: 'center' }} />

                    {/* PITCH CONTROL (Expanded) */}
                    <Box sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        flex: 1,
                    }}>
                        <TuneIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                        <Slider
                            value={pitch}
                            min={-12} max={12} step={1}
                            onChange={handlePitchChange}
                            size="small"
                            sx={{
                                color: 'primary.main',
                                '& .MuiSlider-thumb': { width: 12, height: 12 }
                            }}
                        />
                        <Typography variant="caption" sx={{ minWidth: 24, textAlign: 'right', fontFamily: 'monospace' }}>
                            {pitch > 0 ? '+' : ''}{pitch}
                        </Typography>
                    </Box>
                </Box>

                {/* RIGHT: ADMIN CONTROLS */}
                {/* RIGHT: ADMIN CONTROLS REMOVED (Moved to Header) */}
                {/* 
                   isCreator && (
                     ... Delete Button was here ...
                   )
                */}
            </Box>

            {/* SPEAKER MANAGEMENT (Expandable or Compact List) */}
            {isCreator && activeSpeakers.filter(s => s.userId !== myUserId).length > 0 && (
                <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ mb: 1, display: 'block', fontWeight: 600 }}>
                        MANAGE
                    </Typography>
                    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                        {activeSpeakers.filter(s => s.userId !== myUserId).map(s => (
                            <Paper
                                key={s.socketId}
                                variant="outlined"
                                sx={{
                                    display: 'flex', alignItems: 'center', gap: 1,
                                    pl: 1, pr: 0.5, py: 0.5,
                                    bgcolor: 'background.default', borderRadius: 1
                                }}
                            >
                                <Typography variant="caption" sx={{ maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {formatAddress(s.username)}
                                </Typography>
                                <IconButton
                                    size="small"
                                    color="error"
                                    onClick={() => onKickSpeaker(s.socketId, s.username)}
                                    sx={{ p: 0.5 }}
                                >
                                    <PersonRemoveIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                            </Paper>
                        ))}
                    </Stack>
                </Box>
            )}
        </Paper>
    );
};

export default RoomControls;
