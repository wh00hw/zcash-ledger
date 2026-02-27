import React from 'react';
import { useTheme } from '@mui/material/styles';
import { Box } from '@mui/material';

const Logo = ({ width = 265, height = 80, showText = true, mobile = false }) => {
    const theme = useTheme();
    const isLight = theme.palette.mode === 'light';

    // Scale factor for generic resizing if needed, though viewbox handles most

    const effectiveWidth = mobile ? 140 : width;
    const effectiveHeight = mobile ? 45 : height;

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg
                width={effectiveWidth}
                height={effectiveHeight}
                viewBox="0 0 265 80"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                preserveAspectRatio="xMidYMid meet"
            >
                {/* Ear - Gray Outline */}
                <path d="M50 20C60 20 67 28 67 40C67 55 57 65 45 65C40 65 37 60 37 60" stroke={isLight ? "#4A4A4A" : "#EAEAEA"} strokeWidth="3" strokeLinecap="round" />
                <path d="M50 28C55 28 59 32 59 40C59 45 55 50 53 50" stroke={isLight ? "#4A4A4A" : "#EAEAEA"} strokeWidth="2.5" strokeLinecap="round" />

                {/* Mouth/Lips - Separated Pink Strokes */}
                {/* Upper Lip */}
                <path d="M12 37 Q25 25 38 37" stroke={isLight ? "#F4C2C2" : "#F4C2C2"} strokeWidth="5" strokeLinecap="round" fill="none" />
                {/* Lower Lip */}
                <path d="M16 46 Q26 56 36 46" stroke={isLight ? "#F4C2C2" : "#F4C2C2"} strokeWidth="5" strokeLinecap="round" fill="none" />

                {/* Text - Only show if requested */}
                {showText && (
                    <text x="80" y="52" fill={isLight ? "#4A4A4A" : "#EAEAEA"} fontFamily="'Manrope', sans-serif" fontSize="32" fontWeight="800" letterSpacing="-1px">
                        eavesdrop
                    </text>
                )}
            </svg>
        </Box>
    );
};

export default Logo;
