import React, { useState } from 'react';
import { Box, List, ListItem, Paper, Chip, Typography, TextField, IconButton } from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import SendIcon from '@mui/icons-material/Send';
import ReplyIcon from '@mui/icons-material/Reply';
import CloseIcon from '@mui/icons-material/Close';
import { motion, useAnimation } from 'framer-motion';
import { getUserColor } from '../../utils';

import { formatAddress } from '../../utils/format';

const MessageBubble = ({ m, isMe, onReply, userColor }) => {
    const theme = useTheme();

    // If system message, simple render
    if (m.isSystem) {
        const parts = m.text.split(/(0x[a-fA-F0-9]{40})/g);
        return (
            <ListItem sx={{ justifyContent: 'center', py: 1 }}>
                <Chip
                    label={
                        <span>
                            {parts.map((part, i) =>
                                part.match(/^0x[a-fA-F0-9]{40}$/) ? formatAddress(part) : part
                            )}
                        </span>
                    }
                    size="small"
                    sx={{ fontSize: '0.7rem', bgcolor: 'rgba(255,255,255,0.05)' }}
                />
            </ListItem>
        );
    }

    // Interactive Bubble
    return (
        <ListItem sx={{ flexDirection: 'column', alignItems: isMe ? 'flex-end' : 'flex-start', py: 0.5, px: 0, overflow: 'visible' }}>
            <Box sx={{ position: 'relative', width: '100%', display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start' }}>

                <motion.div
                    drag="x"
                    dragConstraints={{ left: 0, right: 0 }} // Elastic snap back
                    dragElastic={{ right: 0.5 }} // Allow pulling right
                    onDragEnd={(e, info) => {
                        if (info.offset.x > 50) {
                            onReply(m);
                        }
                    }}
                    style={{ touchAction: 'none', cursor: 'grab', position: 'relative', maxWidth: '85%' }}
                    whileDrag={{ scale: 1.02 }}
                >
                    <Paper
                        elevation={0}
                        sx={{
                            p: 1.5,
                            px: 2.5,
                            borderRadius: 6,
                            borderTopRightRadius: isMe ? 4 : 24,
                            borderTopLeftRadius: isMe ? 24 : 4,
                            borderBottomRightRadius: isMe ? 4 : 24,
                            borderBottomLeftRadius: isMe ? 24 : 4,
                            // Glassy look for "Me", darker for others
                            bgcolor: isMe
                                ? alpha(theme.palette.primary.main, 0.15)
                                : alpha(theme.palette.background.paper, 0.6),
                            color: 'text.primary',
                            border: isMe
                                ? `1px solid ${alpha(theme.palette.primary.main, 0.3)}`
                                : `1px solid ${alpha(theme.palette.divider, 0.1)}`,
                            boxShadow: '0 4px 15px rgba(0,0,0,0.05)',
                        }}
                    >
                        {/* Reply Context (Minimal Design) */}
                        {m.replyTo && (
                            <Box
                                sx={{
                                    pl: 1.5,
                                    mb: 0.5,
                                    borderLeft: '2px solid',
                                    borderColor: isMe ? alpha(theme.palette.primary.main, 0.5) : alpha(theme.palette.secondary.main, 0.5),
                                    display: 'flex', flexDirection: 'column'
                                }}
                            >
                                <Typography variant="caption" sx={{ fontWeight: 700, color: isMe ? theme.palette.primary.main : theme.palette.secondary.main, lineHeight: 1 }}>
                                    {formatAddress(m.replyTo.username)}
                                </Typography>
                                <Typography variant="caption" noWrap sx={{ color: 'text.secondary', opacity: 0.8 }}>
                                    {m.replyTo.message || '...'}
                                </Typography>
                            </Box>
                        )}

                        {!isMe && (
                            <Typography variant="caption" display="block" sx={{ fontWeight: 800, mb: 0.5, color: userColor, letterSpacing: '0.02em' }}>
                                {formatAddress(m.username) || 'Unknown'}
                            </Typography>
                        )}
                        <Typography variant="body2" sx={{ lineHeight: 1.4, fontWeight: 500 }}>{m.text}</Typography>
                    </Paper>
                </motion.div>
            </Box>
        </ListItem>
    );
};

const ChatPanel = ({ messages, username, sendMessage, messagesEndRef, tippingButton }) => {
    const theme = useTheme();
    const [replyingTo, setReplyingTo] = useState(null);
    const inputRef = React.useRef(null); // Ref for input

    const handleReply = (msg) => {
        setReplyingTo(msg);
        // Timeout ensures state update renders first, then focus triggers keyboard
        setTimeout(() => {
            if (inputRef.current) {
                inputRef.current.focus();
            }
        }, 50);
    };

    const handleSend = (e) => {
        e.preventDefault();
        const input = e.target.elements.msg;
        const txt = input.value.trim();
        if (!txt) return;

        // Call parent logic with (text, replyToObject)
        sendMessage(txt, replyingTo);

        input.value = '';
        setReplyingTo(null);
    };

    return (
        <Box
            sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                bgcolor: 'background.paper',
                overflow: 'hidden',
                position: 'relative'
            }}
        >
            {/* Messages */}
            <List sx={{ flex: 1, overflowY: 'auto', p: 2, bgcolor: 'background.default' }}>
                {messages.map((m, i) => (
                    <MessageBubble
                        key={i}
                        m={m}
                        isMe={m.username === username}
                        userColor={getUserColor(m.username || 'Anon', theme.palette.mode)}
                        onReply={handleReply}
                    />
                ))}
                <div ref={messagesEndRef} />
            </List>

            {/* Reply Preview */}
            {replyingTo && (
                <Box sx={{ p: 1, px: 2, bgcolor: 'background.paper', borderTop: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', pl: 1, borderLeft: '2px solid', borderColor: 'secondary.main' }}>
                        <Typography variant="caption" color="secondary.main" fontWeight={700}>
                            Replying to {formatAddress(replyingTo.username)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 200 }}>
                            {replyingTo.text}
                        </Typography>
                    </Box>
                    <IconButton size="small" onClick={() => setReplyingTo(null)}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </Box>
            )}

            {/* Input Area */}
            <Box component="form" onSubmit={handleSend} sx={{ p: 2, pt: replyingTo ? 1 : 2, bgcolor: 'background.paper', borderTop: !replyingTo ? '1px solid' : 'none', borderColor: 'divider', display: 'flex', gap: 1, flexShrink: 0 }}>
                <TextField
                    inputRef={inputRef}
                    name="msg"
                    placeholder={replyingTo ? "Type your reply..." : "Send a message..."}
                    fullWidth
                    size="small"
                    variant="outlined"
                    autoComplete="off"
                    onFocus={(e) => {
                        e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                />
                {/* Floating Tip Button */}
                {tippingButton}
                <IconButton
                    type="submit"
                    color="primary"
                    sx={{
                        bgcolor: 'primary.main',
                        color: 'primary.contrastText',
                        borderRadius: '50%',
                        width: 40,
                        height: 40,
                        '&:hover': { bgcolor: 'primary.dark' }
                    }}
                >
                    <SendIcon />
                </IconButton>
            </Box>
        </Box>
    );
};

export default ChatPanel;
