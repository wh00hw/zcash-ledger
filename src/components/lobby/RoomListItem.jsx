import React from 'react';
import { Card, Box, Typography, Chip, Avatar, Button, keyframes } from '@mui/material';
import HeadphonesIcon from '@mui/icons-material/Headphones';
import MicIcon from '@mui/icons-material/Mic';
import PeopleIcon from '@mui/icons-material/People';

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

import { formatAddress } from '../../utils/format';

const RoomListItem = ({ room, onJoin, isMyRoom, isSpeaker }) => {
    return (
        <Card sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            p: 2,
            gap: 2,
            transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            cursor: 'pointer',
            border: '1px solid transparent',
            '&:hover': {
                transform: 'translateY(-2px)',
                bgcolor: 'rgba(255,255,255,0.02)',
                borderColor: 'rgba(255,255,255,0.05)'
            }
        }}
            onClick={() => onJoin(room.id)}
        >
            {/* LEFT: Avatar & Info Grouped */}
            <Box sx={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0, gap: 2 }}>

                {/* Visual Indicator */}
                <Avatar sx={{
                    width: 48,
                    height: 48,
                    bgcolor: room.isLive ? 'rgba(76, 175, 80, 0.1)' : 'rgba(255,255,255,0.03)',
                    color: room.isLive ? 'success.main' : 'text.disabled',
                    animation: room.isLive ? `${pulse} 2s infinite` : 'none',
                    border: room.isLive ? '1px solid rgba(76, 175, 80, 0.5)' : '1px solid rgba(255,255,255,0.05)'
                }}>
                    <HeadphonesIcon />
                </Avatar>

                {/* Text Content */}
                <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                        <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.1, fontSize: '1.1rem' }} noWrap>
                            {room.name}
                        </Typography>
                        {room.listeners > 5 && (
                            <Chip label="HOT" color="error" size="small" sx={{ height: 16, fontSize: '0.6rem', fontWeight: 800 }} />
                        )}
                    </Box>

                    {/* Subtitle Row: Creator • Speakers • Listeners */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, color: 'text.secondary', flexWrap: 'wrap' }}>
                        <Typography variant="body2" sx={{ fontSize: '0.85rem' }} noWrap>
                            by {formatAddress(room.creatorName)}
                        </Typography>

                        <Box sx={{ width: 3, height: 3, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.3)' }} />

                        {/* Stats Group */}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }} title="Speakers">
                                <MicIcon sx={{ fontSize: '0.9rem', color: room.speakers?.length > 0 ? 'primary.main' : 'inherit' }} />
                                <Typography variant="caption" fontWeight={600} sx={{ fontSize: '0.8rem' }}>
                                    {room.speakers ? room.speakers.length : 0}
                                </Typography>
                            </Box>

                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }} title="Listeners">
                                <PeopleIcon sx={{ fontSize: '0.9rem', color: room.listeners > 0 ? 'secondary.main' : 'inherit' }} />
                                <Typography variant="caption" fontWeight={600} sx={{ fontSize: '0.8rem' }}>
                                    {room.listeners || 0}
                                </Typography>
                            </Box>
                        </Box>
                    </Box>
                </Box>
            </Box>

            {/* RIGHT: Action Button Centered */}
            <Box sx={{ display: 'flex', alignItems: 'center', pl: 1 }}>
                <Button
                    variant={isMyRoom || isSpeaker ? "contained" : "outlined"}
                    color={isMyRoom || isSpeaker ? "secondary" : "primary"}
                    size="small"
                    onClick={(e) => {
                        e.stopPropagation(); // Prevent card click
                        onJoin(room.id);
                    }}
                    sx={{
                        borderRadius: 8,
                        px: 2.5,
                        minWidth: 80,
                        height: 36,
                        textTransform: 'none',
                        fontWeight: 600,
                        boxShadow: isMyRoom || isSpeaker ? 4 : 'none'
                    }}
                >
                    {isMyRoom || isSpeaker ? 'Talk' : 'Join'}
                </Button>
            </Box>
        </Card>
    );
};

export default RoomListItem;
