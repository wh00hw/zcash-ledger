import React, { useRef, useEffect } from 'react';

const AudioPlayer = ({ stream }) => {
    const r = useRef(null);
    useEffect(() => {
        const el = r.current;
        if (el && stream) {
            if (el.srcObject === stream) return; // Same stream, do nothing

            el.srcObject = stream;
            el.play().catch(err => {
                // Ignore AbortError which happens on rapid stream switches
                if (err.name !== 'AbortError') console.error("AutoPlay Error:", err);
            });
        }
    }, [stream]);
    return <audio ref={r} autoPlay playsInline style={{ display: 'none' }} />;
};

export default AudioPlayer;
