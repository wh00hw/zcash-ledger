import React, { useState, useEffect } from 'react';
import { Box, ThemeProvider, CssBaseline } from '@mui/material';
import AudioPlayer from '../AudioPlayer';
import RoomHeader from './RoomHeader';
import RoomControls from './RoomControls';
import ChatPanel from './ChatPanel';
import TippingPanel from '../TippingPanel';
import CreatorLeaveWarning from '../dialogs/CreatorLeaveWarning';

const RoomView = ({
    theme,
    remoteStreams,
    activeSpeakers,
    // Props for Header
    currentRoom,
    onLeave,
    isSpeaker,
    roomStats,
    onShare,
    showControls,
    onToggleControls,
    // Props for Controls
    pitch,
    onUpdatePitch,
    isMuted,
    onToggleMute,
    isCreator,
    isVoiceTest,
    onToggleVoiceTest,
    onCopyInvite,
    onDeleteRoom,
    socketId,
    onKickSpeaker,
    // Props for Chat
    messages,
    username,
    sendMessage,
    messagesEndRef,
    // Props for Tipping
    socket,
    linkedWallet,
    walletProvider,
    onConnectWallet,
    userAuthType = 'wallet' // Current user's auth type
}) => {
    // Tipping disabled if:
    // 1. Room creator used social login (can't receive tips) OR
    // 2. Current user used social login (can't send tips - embedded wallet issues)
    const isTippingDisabled = currentRoom?.creatorAuthType === 'social' || userAuthType === 'social';

    // Debug: log tipping state
    useEffect(() => {
        console.log('[RoomView] creatorAuthType:', currentRoom?.creatorAuthType, 'userAuthType:', userAuthType, 'isTippingDisabled:', isTippingDisabled);
    }, [currentRoom?.creatorAuthType, userAuthType, isTippingDisabled]);

    const tippingPanelRef = React.useRef(null);
    const [tippingButtonElement, setTippingButtonElement] = useState(null);
    const [showLeaveWarning, setShowLeaveWarning] = useState(false);

    const handleDeleteAttempt = () => {
        // If tips exist, trigger the withdrawal flow in TippingPanel
        if (tippingPanelRef.current?.hasTips()) {
            tippingPanelRef.current.openWithdrawDialog();
        } else {
            // Otherwise, standard delete (passed from App.jsx)
            onDeleteRoom();
        }
    };

    const handleLeaveAttempt = () => {
        // If creator and has tips, warn them they are leaving funds behind (if not suppressed)
        if (isCreator && tippingPanelRef.current?.hasTips() && !localStorage.getItem('eavesdrop_suppress_creator_leave_warning')) {
            setShowLeaveWarning(true);
        } else {
            onLeave();
        }
    };

    // Update tipping button element when ref changes
    useEffect(() => {
        if (tippingPanelRef.current?.renderFloatingButton) {
            setTippingButtonElement(tippingPanelRef.current.renderFloatingButton());
        }
    }, [tippingPanelRef.current]);

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            {/* Invisible Audio Players */}
            {remoteStreams.map(s => <AudioPlayer key={s.id} stream={s.stream} />)}

            <Box sx={{ display: 'flex', flexDirection: 'column', height: '100dvh', overflow: 'hidden' }}>

                {/* Header + Compact Controls Wrapper */}
                <Box sx={{ flexShrink: 0, zIndex: 10 }}>
                    <RoomHeader
                        currentRoom={currentRoom}
                        onLeave={handleLeaveAttempt}
                        isSpeaker={isSpeaker}
                        remoteStreams={remoteStreams}
                        activeSpeakers={activeSpeakers}
                        roomStats={roomStats}
                        onShare={onShare}
                        showControls={showControls}
                        onToggleControls={onToggleControls}
                        isCreator={isCreator}
                        onCopyInvite={onCopyInvite}
                        onDeleteRoom={handleDeleteAttempt}
                    />

                    {isSpeaker && (
                        <RoomControls
                            pitch={pitch}
                            onUpdatePitch={onUpdatePitch}
                            isMuted={isMuted}
                            onToggleMute={onToggleMute}
                            isCreator={isCreator}
                            isVoiceTest={isVoiceTest}
                            onToggleVoiceTest={onToggleVoiceTest}
                            onCopyInvite={onCopyInvite}
                            onDeleteRoom={handleDeleteAttempt} // Use intercepted handler
                            activeSpeakers={activeSpeakers}
                            socketId={socketId}
                            myUserId={username}
                            onKickSpeaker={onKickSpeaker}
                        />
                    )}
                </Box>

                {/* Chat fills the rest */}
                <ChatPanel
                    messages={messages}
                    username={username}
                    sendMessage={sendMessage}
                    messagesEndRef={messagesEndRef}
                    tippingButton={tippingButtonElement}
                />

                {/* TIPPING PANEL (renders bottom sheet + manages state) */}
                {/* Tipping disabled if room creator used social login */}
                {!isTippingDisabled && (
                    <TippingPanel
                        ref={tippingPanelRef}
                        socket={socket}
                        roomId={currentRoom?.id}
                        isOrganizer={isCreator}
                        linkedWallet={linkedWallet}
                        walletProvider={walletProvider}
                        onConnectWallet={onConnectWallet}
                        onButtonRender={setTippingButtonElement}
                    />
                )}

                {/* Creator Leave Warning Dialog */}
                <CreatorLeaveWarning
                    open={showLeaveWarning}
                    onClose={() => setShowLeaveWarning(false)}
                    onLeave={onLeave}
                    onWithdraw={() => {
                        setShowLeaveWarning(false);
                        handleDeleteAttempt();
                    }}
                />
            </Box>
        </ThemeProvider>
    );
};

export default RoomView;
