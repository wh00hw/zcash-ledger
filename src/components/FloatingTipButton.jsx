import React, { useEffect, useState } from 'react';
import { Box, Badge, IconButton, Typography, Zoom } from '@mui/material';
import { useTheme, alpha } from '@mui/material/styles';
import { motion } from 'framer-motion';

const FloatingTipButton = ({ totalTips, hasNewTip, onClick, enabled }) => {
    const theme = useTheme();
    const [pulse, setPulse] = useState(false);

    // Trigger pulse animation on new tips
    useEffect(() => {
        if (hasNewTip) {
            setPulse(true);
            setTimeout(() => setPulse(false), 1000);
        }
    }, [hasNewTip]);

    if (!enabled) return null;

    const tipAmount = parseFloat(totalTips);
    const hasTips = tipAmount > 0;

    return (
        <Zoom in={true} timeout={500}>
            <Box
                component={motion.div}
                animate={pulse ? { scale: [1, 1.15, 1] } : {}}
                transition={{ duration: 0.4, ease: "easeInOut" }}
                sx={{ position: 'relative' }}
            >
                <IconButton
                    onClick={onClick}
                    sx={{
                        width: 48,
                        height: 48,
                        borderRadius: 3,
                        bgcolor: alpha(theme.palette.primary.main, 0.1),
                        border: `2px solid ${alpha('#F4C2C2', 0.4)}`,
                        backdropFilter: 'blur(10px)',
                        boxShadow: `0 4px 20px ${alpha('#E84142', 0.3)}`,
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        '&:hover': {
                            bgcolor: alpha(theme.palette.primary.main, 0.2),
                            transform: 'translateY(-2px)',
                            boxShadow: `0 8px 30px ${alpha('#E84142', 0.5)}`,
                            border: `2px solid ${alpha('#F4C2C2', 0.7)}`,
                        },
                        '&:active': {
                            transform: 'translateY(0px)',
                        }
                    }}
                >
                    <Box
                        component="img"
                        src="/avax.svg"
                        sx={{
                            width: 24,
                            height: 24,
                            filter: 'drop-shadow(0 0 8px rgba(232,65,66,0.6))',
                            animation: pulse ? 'none' : 'gentle-float 3s ease-in-out infinite',
                            '@keyframes gentle-float': {
                                '0%, 100%': { transform: 'translateY(0px)' },
                                '50%': { transform: 'translateY(-3px)' }
                            }
                        }}
                    />
                </IconButton>

                {/* Badge with tip amount */}
                {hasTips && (
                    <Box
                        component={motion.div}
                        initial={{ scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                        sx={{
                            position: 'absolute',
                            top: -8,
                            right: -8,
                            bgcolor: '#E84142',
                            color: 'white',
                            borderRadius: 2,
                            px: 1,
                            py: 0.25,
                            fontSize: '0.65rem',
                            fontWeight: 'bold',
                            boxShadow: `0 2px 8px ${alpha('#E84142', 0.6)}`,
                            border: `2px solid ${theme.palette.background.paper}`,
                            minWidth: 32,
                            textAlign: 'center',
                            whiteSpace: 'nowrap'
                        }}
                    >
                        {tipAmount < 1 ? tipAmount.toFixed(3) : tipAmount.toFixed(1)}
                    </Box>
                )}
            </Box>
        </Zoom>
    );
};

export default FloatingTipButton;
