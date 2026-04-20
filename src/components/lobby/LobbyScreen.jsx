import React, { useState } from 'react';
import { Box, Typography, Button, IconButton, Paper, Stack, Container, Tabs, Tab, Badge, Dialog, DialogTitle, DialogContent, DialogActions, TextField, InputAdornment, Tooltip, Snackbar } from '@mui/material';
import InfoIcon from '@mui/icons-material/Info';
import ExitToAppIcon from '@mui/icons-material/ExitToApp';
import AddIcon from '@mui/icons-material/Add';
import LockIcon from '@mui/icons-material/Lock';
import DnsIcon from '@mui/icons-material/Dns';
import MicIcon from '@mui/icons-material/Mic';
import PersonIcon from '@mui/icons-material/Person';
import PublicIcon from '@mui/icons-material/Public';
import SearchIcon from '@mui/icons-material/Search';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CheckIcon from '@mui/icons-material/Check';
import RoomListItem from './RoomListItem';
import Logo from '../Logo';
import { motion, AnimatePresence } from 'framer-motion';
import storage from '../../utils/storage';

import { formatAddress } from '../../utils/format';

const LobbyScreen = ({
    username,
    hasPassword,
    onLogout,
    serverUrl,
    onOpenCreate,
    rooms,
    onJoinRoom,
    isConnected // Add prop
}) => {
    const [tabIndex, setTabIndex] = useState(2); // Default to "All" (2)
    const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [addressCopied, setAddressCopied] = useState(false);

    const handleCopyAddress = async () => {
        if (!username) return;
        try {
            await navigator.clipboard.writeText(username);
            setAddressCopied(true);
        } catch (e) {
            console.error('[LobbyScreen] clipboard copy failed', e);
        }
    };

    // Filter Rooms
    const myRooms = rooms.filter(r => r.creatorUserId === username);
    const speakerRooms = rooms.filter(r => {
        // I am a speaker if I have a token for this room OR I am the creator
        const hasToken = storage.getItem(`speaker_token_${r.id}`);
        return hasToken || r.creatorUserId === username;
    });

    const categories = [
        { id: 0, label: 'My Rooms', icon: <PersonIcon fontSize="small" />, data: myRooms },
        { id: 1, label: 'Speaker', icon: <MicIcon fontSize="small" />, data: speakerRooms },
        { id: 2, label: 'All Rooms', icon: <PublicIcon fontSize="small" />, data: rooms }
    ];

    const handleTabChange = (_, newValue) => {
        setTabIndex(newValue);
    };

    // Swipe Logic
    const swipeConfidenceThreshold = 10000;
    const swipePower = (offset, velocity) => {
        return Math.abs(offset) * velocity;
    };

    const handleSwipe = (e, { offset, velocity }) => {
        const swipe = swipePower(offset.x, velocity.x);

        if (swipe < -swipeConfidenceThreshold) {
            // Swipe Left -> Next Tab
            if (tabIndex < 2) setTabIndex(p => p + 1);
        } else if (swipe > swipeConfidenceThreshold) {
            // Swipe Right -> Prev Tab
            if (tabIndex > 0) setTabIndex(p => p - 1);
        }
    };

    const activeList = categories[tabIndex].data.filter(room => {
        if (!searchTerm) return true;
        const term = searchTerm.toLowerCase();

        const nameMatch = room.name?.toLowerCase().includes(term);
        const creatorNameMatch = room.creatorName?.toLowerCase().includes(term);
        const creatorIdMatch = room.creatorUserId?.toLowerCase().includes(term);

        return nameMatch || creatorNameMatch || creatorIdMatch;
    });

    return (
        <Container maxWidth="sm" sx={{ height: '100dvh', display: 'flex', flexDirection: 'column', py: 2 }}>
            {/* TOP BAR */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, px: 1 }}>
                <Box sx={{ ml: -1 }}>
                    <Logo width={160} height={45} mobile={false} />
                </Box>

                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                    <Tooltip title={addressCopied ? 'Copied!' : 'Click to copy full address'} arrow>
                        <Box
                            component="button"
                            type="button"
                            onClick={handleCopyAddress}
                            sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 0.75,
                                px: 1,
                                py: 0.5,
                                border: 'none',
                                background: 'transparent',
                                borderRadius: 1.5,
                                cursor: 'pointer',
                                color: 'text.secondary',
                                transition: 'all 0.15s',
                                '&:hover': {
                                    bgcolor: 'rgba(255,255,255,0.05)',
                                    color: 'text.primary'
                                },
                                '&:active': {
                                    transform: 'scale(0.97)'
                                }
                            }}
                        >
                            <Typography variant="body2" sx={{ fontWeight: 600, fontFamily: 'monospace', fontSize: 13 }}>
                                {formatAddress(username)}
                            </Typography>
                            {addressCopied
                                ? <CheckIcon sx={{ fontSize: 14, color: 'success.main' }} />
                                : <ContentCopyIcon sx={{ fontSize: 14, opacity: 0.6 }} />}
                        </Box>
                    </Tooltip>
                    <Box sx={{ display: 'flex', gap: 1 }}>
                        <IconButton onClick={() => setShowPrivacyInfo(true)} color="primary" size="small" title="Privacy Info">
                            <InfoIcon fontSize="small" />
                        </IconButton>
                        <IconButton onClick={onLogout} color="error" size="small" title="Logout">
                            <ExitToAppIcon fontSize="small" />
                        </IconButton>
                    </Box>
                </Box>
            </Box>
            <Snackbar
                open={addressCopied}
                autoHideDuration={2000}
                onClose={() => setAddressCopied(false)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                message="Address copied to clipboard"
            />

            {/* CREATE CTA */}
            <Paper
                elevation={0}
                sx={{
                    p: 2.5, mb: 3, borderRadius: 6,
                    background: 'linear-gradient(135deg, rgba(255, 105, 180, 0.1), rgba(147, 112, 219, 0.1))',
                    border: '1px solid rgba(255, 255, 255, 0.05)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                }}
            >
                <Box sx={{ maxWidth: '60%' }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.2 }}>Whisper Your Secrets</Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.1, display: 'block', mt: 0.5 }}>
                        Host confidential rooms. Speak freely.
                    </Typography>
                </Box>
                <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={onOpenCreate}
                    size="small"
                    sx={{ borderRadius: 8, px: 3, fontWeight: 700, boxShadow: '0 4px 12px rgba(255, 105, 180, 0.3)' }}
                >
                    Create
                </Button>
            </Paper>

            {/* TABS HEADER */}
            <Paper
                elevation={0}
                square
                sx={{
                    bgcolor: 'transparent',
                    borderBottom: '1px solid',
                    borderColor: 'divider',
                    mb: 2
                }}
            >
                <Tabs
                    value={tabIndex}
                    onChange={handleTabChange}
                    variant="fullWidth"
                    textColor="primary"
                    indicatorColor="primary"
                    sx={{
                        '& .MuiTab-root': { minHeight: 48, textTransform: 'none', fontWeight: 700, fontSize: '0.9rem' }
                    }}
                >
                    {categories.map((cat, index) => (
                        <Tab
                            key={cat.id}
                            icon={cat.icon}
                            iconPosition="start"
                            label={
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    {cat.label}
                                    {cat.data.length > 0 && (
                                        <Box sx={{
                                            bgcolor: 'primary.main',
                                            color: 'primary.contrastText',
                                            borderRadius: '10px',
                                            px: 0.8,
                                            py: 0.2,
                                            fontSize: '0.7rem',
                                            fontWeight: 800,
                                            minWidth: 20,
                                            display: 'flex',
                                            justifyContent: 'center'
                                        }}>
                                            {cat.data.length}
                                        </Box>
                                    )}
                                </Box>
                            }
                        />
                    ))}
                </Tabs>
            </Paper>

            {/* SEARCH BAR */}
            <Box sx={{ px: 1, mb: 2 }}>
                <TextField
                    fullWidth
                    placeholder="Search rooms..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    variant="outlined"
                    size="small"
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon color="action" fontSize="small" />
                                </InputAdornment>
                            ),
                            sx: {
                                borderRadius: 3,
                                bgcolor: 'rgba(255,255,255,0.03)',
                                '& fieldset': { border: 'none' },
                                '&:hover': { bgcolor: 'rgba(255,255,255,0.06)' },
                            }
                        }
                    }}
                />
            </Box>

            {/* SWIPEABLE LIST AREA */}
            <Box
                component={motion.div}
                sx={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.2}
                onDragEnd={handleSwipe}
            >
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={tabIndex}
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -20 }}
                        transition={{ duration: 0.2 }}
                        style={{ height: '100%', overflowY: 'auto' }}
                    >
                        <Stack spacing={2} sx={{ pb: 10, px: 1 }}>
                            {activeList.length === 0 ? (
                                <Box sx={{
                                    mt: 4,
                                    p: 4,
                                    textAlign: 'center',
                                    opacity: 0.5,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: 2
                                }}>
                                    {tabIndex === 0 && <PersonIcon sx={{ fontSize: 40 }} />}
                                    {tabIndex === 1 && <MicIcon sx={{ fontSize: 40 }} />}
                                    {tabIndex === 2 && <PublicIcon sx={{ fontSize: 40 }} />}
                                    <Typography variant="body2">
                                        {tabIndex === 0 ? "You haven't created any rooms yet." :
                                            tabIndex === 1 ? "You aren't a speaker in any active rooms." :
                                                "No active rooms found."}
                                    </Typography>
                                </Box>
                            ) : (
                                activeList.map(r => {
                                    // Case-insensitive comparison for wallet addresses
                                    const isMyRoom = r.creatorUserId?.toLowerCase() === username?.toLowerCase();
                                    // Check if user is a speaker (has token OR is in speakers list OR is creator)
                                    const isSpeaker = !!storage.getItem(`speaker_token_${r.id}`) ||
                                        isMyRoom ||
                                        r.speakers?.some(s => s.userId?.toLowerCase() === username?.toLowerCase());

                                    return (
                                        <RoomListItem
                                            key={r.id}
                                            room={r}
                                            onJoin={onJoinRoom}
                                            isMyRoom={isMyRoom}
                                            isSpeaker={isSpeaker}
                                        />
                                    );
                                })
                            )}
                        </Stack>
                    </motion.div>
                </AnimatePresence>
            </Box>

            {/* SERVER STATUS FOOTER */}
            <Box sx={{
                position: 'fixed',
                bottom: 0, left: 0, right: 0,
                p: 1, px: 2,
                bgcolor: 'background.paper',
                borderTop: '1px solid', borderColor: 'divider',
                display: 'flex', alignItems: 'center', gap: 1, opacity: 0.8,
                zIndex: 5
            }}>
                <DnsIcon sx={{ fontSize: '0.8rem' }} />
                <Typography variant="caption" sx={{ fontFamily: 'monospace', fontSize: '0.7rem' }}>
                    {serverUrl.replace(/https?:\/\//, '')}
                </Typography>
                <Box component="span" sx={{
                    width: 6, height: 6,
                    bgcolor: isConnected ? '#00e676' : '#ff1744', // Green if connected, Red if not
                    borderRadius: '50%', ml: 'auto',
                    transition: 'background-color 0.3s'
                }} />
                <Typography variant="caption" sx={{
                    color: isConnected ? '#00e676' : '#ff1744',
                    fontSize: '0.7rem',
                    transition: 'color 0.3s'
                }}>
                    {isConnected ? 'Online' : 'Offline'}
                </Typography>
            </Box>

            {/* PRIVACY DIALOG */}
            <Dialog
                open={showPrivacyInfo}
                onClose={() => setShowPrivacyInfo(false)}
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
                <DialogTitle sx={{ p: 3, pb: 1, fontWeight: 800 }}>Privacy & Vision</DialogTitle>
                <DialogContent sx={{ px: 3 }}>
                    <Typography variant="body2" paragraph color="text.secondary">
                        Eavesdrop is designed to be a safe, ephemeral space for conversations.
                    </Typography>

                    <Box sx={{ mt: 2 }}>
                        <Typography variant="subtitle2" color="primary" gutterBottom fontWeight={700}>
                            Zero-Log Policy
                        </Typography>
                        <Typography variant="body2" paragraph color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                            Our servers are configured with a strict Zero-Log middleware.
                            We do not store your IP address or request headers.
                            Logs are scrubbed in real-time to ensure your anonymity from the server admin.
                        </Typography>

                        <Typography variant="subtitle2" color="primary" gutterBottom fontWeight={700}>
                            Encryption
                        </Typography>
                        <Typography variant="body2" paragraph color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                            All audio traffic is encrypted in transit using industry-standard WebRTC security (DTLS/SRTP).
                        </Typography>

                        <Typography variant="subtitle2" color="primary" gutterBottom fontWeight={700}>
                            Why not Tor?
                        </Typography>
                        <Typography variant="body2" paragraph color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                            We prioritize real-time audio quality. Tor introduces high latency that makes conversation impossible.
                            Instead, we recommend using a standard VPN.
                        </Typography>
                    </Box>
                </DialogContent>
                <DialogActions sx={{ p: 3 }}>
                    <Button
                        onClick={() => setShowPrivacyInfo(false)}
                        variant="contained"
                        fullWidth
                        size="large"
                        sx={{ borderRadius: 2, fontWeight: 700 }}
                    >
                        Close
                    </Button>
                </DialogActions>
            </Dialog>

        </Container>
    );
};

export default LobbyScreen;
