import React from 'react';
import { Box, Paper, Typography, Button, Alert, Avatar, Stack, Chip, useTheme, Zoom } from '@mui/material';
import { Mic as MicIcon, Headphones as HeadphonesIcon, Person as PersonIcon, ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import Logo from './Logo';
import { formatAddress } from '../utils/format';

const InvitePreview = ({
    invitePreview,
    inviteError,
    hasIdentity,
    onJoin,
    onLogin,
    onCancel
}) => {
    const theme = useTheme();

    // Decide what to show based on error or success
    const isError = !!inviteError;
    const isSpeaker = invitePreview?.token;
    const roomName = invitePreview?.room?.name || 'Unknown Room';
    const creatorName = invitePreview?.room?.creatorName || 'Unknown Host';

    // Dynamic message
    const actionLabel = isSpeaker ? 'Join as Speaker' : 'Join Room'

    return (
        <Box sx={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: 'background.default',
            position: 'relative',
            overflow: 'hidden',
            p: 2
        }}>
            {/* Background Ambient Glow */}
            <Box sx={{
                position: 'absolute',
                width: '600px',
                height: '600px',
                borderRadius: '50%',
                background: !isError
                    ? `radial-gradient(circle, ${theme.palette.primary.main}15 0%, transparent 70%)`
                    : `radial-gradient(circle, ${theme.palette.secondary.main}10 0%, transparent 70%)`,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'none',
                zIndex: 0
            }} />

            <Zoom in={true} style={{ transitionDelay: '100ms' }}>
                <Paper elevation={16} sx={{
                    p: { xs: 3, sm: 5 },
                    maxWidth: 480,
                    width: '100%',
                    textAlign: 'center',
                    position: 'relative',
                    zIndex: 1,
                    background: theme.palette.mode === 'dark'
                        ? 'rgba(30, 30, 35, 0.85)'
                        : 'rgba(255, 255, 255, 0.85)',
                    backdropFilter: 'blur(20px)',
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 4,
                    boxShadow: !isError
                        ? `0 20px 60px -10px ${theme.palette.primary.main}30` // Pink glow for all
                        : '0 20px 60px -10px rgba(0,0,0,0.4)',
                }}>

                    {/* Header Logo */}
                    <Box sx={{ mb: 4, display: 'flex', justifyContent: 'center' }}>
                        <Logo showText={true} height={60} />
                    </Box>

                    {isError ? (
                        <Box>
                            <Alert
                                severity="error"
                                variant="filled"
                                sx={{
                                    mb: 4,
                                    borderRadius: 3,
                                    justifyContent: 'center',
                                    backgroundColor: 'rgba(255, 82, 82, 0.1)',
                                    color: theme.palette.error.light,
                                    border: `1px solid ${theme.palette.error.dark}`
                                }}
                            >
                                {inviteError}
                            </Alert>
                            <Button
                                variant="outlined"
                                fullWidth
                                size="large"
                                onClick={onCancel}
                                sx={{ borderRadius: 3 }}
                            >
                                Back to Lobby
                            </Button>
                        </Box>
                    ) : (
                        <>
                            {/* Badge */}
                            <Chip
                                icon={isSpeaker ? <MicIcon /> : <HeadphonesIcon />}
                                label={isSpeaker ? 'SPEAKER INVITE' : 'ROOM INVITE'}
                                color={isSpeaker ? 'error' : 'secondary'}
                                sx={{
                                    mb: 3,
                                    fontWeight: 800,
                                    px: 1,
                                    letterSpacing: '0.05em'
                                }}
                            />

                            <Typography variant="h3" component="h1" sx={{
                                fontWeight: 800,
                                mb: 1,
                                background: `linear-gradient(135deg, ${theme.palette.primary.light}, ${theme.palette.primary.main})`,
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                lineHeight: 1.2
                            }}>
                                {roomName}
                            </Typography>

                            <Stack direction="row" alignItems="center" justifyContent="center" spacing={1} sx={{ mb: 5, mt: 2 }}>
                                <Typography variant="body1" color="text.secondary" fontWeight={500}>
                                    Hosted by {formatAddress(creatorName)}
                                </Typography>
                            </Stack>

                            <Stack spacing={2}>
                                <Button
                                    variant="contained"
                                    size="large"
                                    fullWidth
                                    onClick={hasIdentity ? onJoin : onLogin}
                                    endIcon={hasIdentity ? <ArrowForwardIcon /> : null}
                                    sx={{
                                        py: 2,
                                        fontSize: '1.1rem',
                                        background: isSpeaker
                                            ? `linear-gradient(90deg, ${theme.palette.primary.main}, ${theme.palette.primary.light})`
                                            : theme.palette.primary.main,
                                        boxShadow: isSpeaker
                                            ? `0 8px 24px ${theme.palette.primary.main}50`
                                            : 'none',
                                    }}
                                >
                                    {actionLabel}
                                </Button>

                                <Button
                                    variant="text"
                                    size="medium"
                                    fullWidth
                                    onClick={onCancel}
                                    sx={{ color: 'text.secondary', opacity: 0.8 }}
                                >
                                    No thanks, maybe later
                                </Button>
                            </Stack>
                        </>
                    )}
                </Paper>
            </Zoom>
        </Box>
    );
};

export default InvitePreview;
