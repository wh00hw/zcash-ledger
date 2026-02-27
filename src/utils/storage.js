// Storage utility - thin wrapper around localStorage

export const storage = {
    setItem: (key, value) => {
        localStorage.setItem(key, value);
    },

    getItem: (key) => {
        return localStorage.getItem(key);
    },

    removeItem: (key) => {
        localStorage.removeItem(key);
    },

    clear: () => {
        // Keys to preserve during logout (user preferences)
        const preservePatterns = ['_suppress_'];
        const shouldPreserve = (key) => preservePatterns.some(p => key.includes(p));

        Object.keys(localStorage).forEach(key => {
            if (!shouldPreserve(key)) {
                localStorage.removeItem(key);
            }
        });
    },
};

export default storage;
