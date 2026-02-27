import { red, pink, purple, deepPurple, indigo, blue, lightBlue, cyan, teal, green, lightGreen, lime, amber, orange, deepOrange } from '@mui/material/colors';

const userColors = [
    red, pink, purple, deepPurple, indigo, blue, lightBlue, cyan, teal, green, lightGreen, lime, amber, orange, deepOrange
];

export const getUserColor = (username, mode) => {
    if (!username) return 'text.primary';
    let hash = 0;
    for (let i = 0; i < username.length; i++) {
        hash = username.charCodeAt(i) + ((hash << 5) - hash);
    }
    const colorObj = userColors[Math.abs(hash) % userColors.length];
    return mode === 'dark' ? colorObj[200] : colorObj[800];
};
