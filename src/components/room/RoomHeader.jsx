import React, { useState } from 'react';
import { Paper, Box, IconButton, Typography, Avatar, keyframes, Button, useMediaQuery, useTheme, Menu, MenuItem, ListItemIcon, ListItemText } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import MicIcon from '@mui/icons-material/Mic';
import HeadphonesIcon from '@mui/icons-material/Headphones';
import PeopleIcon from '@mui/icons-material/People';
import ShareIcon from '@mui/icons-material/Share';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import CloseIcon from '@mui/icons-material/Close';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import { Tooltip } from '@mui/material';
import { formatAddress } from '../../utils/format';

const pulse = keyframes`
  0% {
    box-shadow: 0 0 0 0 rgba(0, 230, 118, 0.4);
  }
  70% {
    box-shadow: 0 0 0 10px rgba(0, 230, 118, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(0, 230, 118, 0);
  }
`;

const RoomHeader = ({
    currentRoom,
    onLeave,
    isSpeaker,
    remoteStreams,
    activeSpeakers,
    roomStats,
    onShare,
    showControls,
    onToggleControls,
    isCreator,
    onCopyInvite,
    onDeleteRoom
}) => {
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
    const [anchorEl, setAnchorEl] = useState(null);
    const menuOpen = Boolean(anchorEl);

    const handleMenuOpen = (event) => setAnchorEl(event.currentTarget);
    const handleMenuClose = () => setAnchorEl(null);

    const handleEndRoom = () => {
        handleMenuClose();
        onDeleteRoom();
    };

    return (
        <Paper
            elevation={1}
            square
            sx={{
                bgcolor: 'background.paper',
                borderBottom: '1px solid',
                borderColor: 'divider',
                zIndex: 10,
                flexShrink: 0
            }}
        >
            <Box sx={{ p: 1, px: isMobile ? 1 : 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 64 }}>

                {/* LEFT: INFO */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: isMobile ? 1 : 2, flex: 1, minWidth: 0, mr: 1 }}>
                    <IconButton onClick={onLeave} size="small" sx={{ mr: isMobile ? 0 : 1, bgcolor: 'rgba(255,255,255,0.05)' }}>
                        <ArrowBackIcon />
                    </IconButton>

                    <Avatar
                        sx={{
                            width: 42, height: 42,
                            bgcolor: 'rgba(76, 175, 80, 0.1)',
                            color: 'success.main',
                            border: '1px solid rgba(76, 175, 80, 0.5)',
                            animation: `${pulse} 2s infinite`,
                            mr: 2
                        }}
                    >
                        <HeadphonesIcon />
                    </Avatar>

                    <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.2 }} noWrap>
                            {currentRoom?.name}
                        </Typography>

                        <Typography variant="caption" display="block" sx={{ color: 'text.secondary', opacity: 0.8, mb: 0.5 }} noWrap>
                            Hosted by {formatAddress(currentRoom?.creatorName)}
                        </Typography>

                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            {/* Live Status */}
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <Box component="span" sx={{ width: 6, height: 8, borderRadius: '50%', bgcolor: '#00e676', display: 'inline-block' }} />
                                {!isMobile && <Typography variant="caption" sx={{ color: '#00e676', fontWeight: 'bold' }}>LIVE</Typography>}
                            </Box>

                            {/* Stats */}
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, opacity: 0.7 }}>
                                <MicIcon sx={{ fontSize: '0.9rem' }} />
                                <Typography variant="caption">
                                    {activeSpeakers.length}
                                </Typography>
                            </Box>

                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, opacity: 0.7 }}>
                                <PeopleIcon sx={{ fontSize: '0.9rem' }} />
                                <Typography variant="caption">
                                    {roomStats.listenerCount}
                                </Typography>
                            </Box>
                        </Box>
                    </Box>
                </Box>

                {/* RIGHT: CONTROLS */}
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    {isCreator && !isMobile && (
                        <Tooltip title={activeSpeakers.length >= 3 ? "Room is full (3/3 speakers)" : "Invite Speaker"}>
                            <span>
                                <IconButton
                                    onClick={onCopyInvite}
                                    size="small"
                                    sx={{ mr: 1, color: 'primary.main' }}
                                    disabled={activeSpeakers.length >= 3}
                                >
                                    <PersonAddIcon />
                                </IconButton>
                            </span>
                        </Tooltip>
                    )}

                    <IconButton onClick={onShare} size="small" sx={{ color: 'primary.main', mr: (isCreator && !isMobile) ? 1 : 0 }} title="Share Listener Link">
                        <ShareIcon />
                    </IconButton>

                    {isCreator && (
                        isMobile ? (
                            <>
                                <IconButton onClick={handleMenuOpen} size="small" sx={{ ml: 0.5 }}>
                                    <MoreVertIcon />
                                </IconButton>
                                <Menu
                                    anchorEl={anchorEl}
                                    open={menuOpen}
                                    onClose={handleMenuClose}
                                    PaperProps={{
                                        sx: { mt: 1, minWidth: 150, bgcolor: 'background.paper', border: '1px solid rgba(255,255,255,0.1)' },
                                        elevation: 8
                                    }}
                                    transformOrigin={{ horizontal: 'right', vertical: 'top' }}
                                    anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
                                >
                                    {/* Mobile: Invite Option in Menu */}
                                    <MenuItem onClick={() => { onCopyInvite(); handleMenuClose(); }} disabled={activeSpeakers.length >= 3}>
                                        <ListItemIcon>
                                            <PersonAddIcon fontSize="small" color="primary" />
                                        </ListItemIcon>
                                        <ListItemText>Invite Speaker</ListItemText>
                                    </MenuItem>

                                    <MenuItem onClick={handleEndRoom} sx={{ color: 'error.main' }}>
                                        <ListItemIcon>
                                            <PowerSettingsNewIcon fontSize="small" color="error" />
                                        </ListItemIcon>
                                        <ListItemText primaryTypographyProps={{ fontWeight: 700 }}>End Room</ListItemText>
                                    </MenuItem>
                                </Menu>
                            </>
                        ) : (
                            <Tooltip title="End Room">
                                <IconButton
                                    onClick={onDeleteRoom}
                                    size="small"
                                    sx={{
                                        color: 'error.main',
                                        bgcolor: 'rgba(211, 47, 47, 0.1)',
                                        '&:hover': { bgcolor: 'rgba(211, 47, 47, 0.2)' },
                                        ml: 1
                                    }}
                                >
                                    <PowerSettingsNewIcon />
                                </IconButton>
                            </Tooltip>
                        )
                    )}
                </Box>
            </Box>
        </Paper>
    );
};

export default RoomHeader;
