import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import * as Tone from 'tone';
import { io } from 'socket.io-client';
import AudioPlayer from './components/AudioPlayer';
// M removed IdentityScreen import
import IdentityScreen from './components/IdentityScreen';
import ConfirmDialog from './components/dialogs/ConfirmDialog';
import CreateRoomDialog from './components/dialogs/CreateRoomDialog';
import LobbyScreen from './components/lobby/LobbyScreen';
import RoomView from './components/room/RoomView';
/* import { getUserColor } from './utils'; // Not needed in App anymore */
import Logo from './components/Logo';
import { Device } from 'mediasoup-client';
import InvitePreview from './components/InvitePreview';
import HeadphoneWarning from './components/dialogs/HeadphoneWarning';
import SocialLoginWarning from './components/dialogs/SocialLoginWarning';
import PersistenceInfoDialog from './components/dialogs/PersistenceInfoDialog';
import storage from './utils/storage'; // Multi-window test support
import { Web3ModalProvider } from './context/Web3ModalContext';
import { useWeb3Modal, useWeb3ModalAccount, useWeb3ModalProvider, useDisconnect } from '@web3modal/ethers/react';


// MUI Imports
import {
  ThemeProvider, createTheme, CssBaseline,
  Box, Container, Typography, TextField, Button,
  Card, Dialog, DialogTitle,
  DialogContent, DialogActions, Slider, Chip, Badge,
  Avatar, List, ListItem, Paper, AppBar, Toolbar,
  IconButton, Stack, Snackbar, Alert, Slide, CircularProgress
} from '@mui/material';

// MUI Icons
import {
  Mic as MicIcon,
  Headphones as HeadphonesIcon,
  Settings as SettingsIcon,
  Send as SendIcon,
  Person as PersonIcon,
  People as PeopleIcon,
  Add as AddIcon,
  ExitToApp as ExitIcon,
  MicOff as MicOffIcon,
  Share as ShareIcon,
  Lock as LockIcon,
  LockOpen as LockOpenIcon
} from '@mui/icons-material';


// Simple socket management - no StrictMode, no complications
let socket = null;

// Username IS the userId (username is already unique)

function App() {
  // --- THEME STATE ---
  // Forced Dark Mode


  const theme = useMemo(() => createTheme({
    palette: {
      mode: 'dark',
      primary: { main: '#F4C2C2', contrastText: '#2D1B2E' }, // Enforced Pastel Pink
      secondary: { main: '#A5D6A7', contrastText: '#1B2E1C' }, // Muted Green
      background: {
        default: '#1A1C20', // Deep Soft Black
        paper: '#25282F'    // Lighter Soft Black
      },
      text: { primary: '#EAEAEA', secondary: '#A0A0A0' },
      divider: 'rgba(255, 255, 255, 0.08)',
    },
    typography: {
      fontFamily: '"Manrope", "Roboto", "Helvetica", "Arial", sans-serif',
      h2: { fontWeight: 800 },
      h4: { fontWeight: 700, letterSpacing: '-0.02em' },
      h6: { fontWeight: 600, letterSpacing: '-0.01em' },
      button: {
        textTransform: 'none',
        fontWeight: 700,
        letterSpacing: '0.02em'
      },
    },
    shape: {
      borderRadius: 24, // Generous curves
    },
    components: {
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 100, // Pill shaped buttons
            padding: '12px 32px',
            boxShadow: 'none',
            fontSize: '1rem',
            '&:hover': {
              boxShadow: '0px 6px 16px rgba(0,0,0,0.08)',
              transform: 'translateY(-1px)',
            },
            transition: 'all 0.2s ease-in-out',
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            borderRadius: 32,
            boxShadow: '0px 8px 32px rgba(0,0,0,0.4)',
            backgroundImage: 'none',
            border: 'none',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          rounded: { borderRadius: 24 },
          elevation0: { boxShadow: 'none' },
          elevation1: { boxShadow: '0px 4px 24px rgba(0,0,0,0.04)' },
        },
      },
      MuiTextField: {
        styleOverrides: {
          root: {
            '& .MuiOutlinedInput-root': {
              borderRadius: 20,
              backgroundColor: 'rgba(255,255,255,0.03)',
              transition: 'background-color 0.2s',
              '& fieldset': {
                borderColor: 'transparent',
              },
              '&:hover': {
                backgroundColor: 'rgba(255,255,255,0.06)',
              },
              '&.Mui-focused': {
                backgroundColor: 'rgba(0,0,0,0.2)',
              },
              '&.Mui-focused fieldset': {
                borderColor: '#E1AFD1',
              },
            }
          }
        }
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            fontWeight: 600,
          },
          filledSecondary: {
            backgroundColor: '#1B2E1C',
            color: '#A5D6A7',
          }
        },
      },
    },
  }), []);

  // --- APP STATE ---
  const { address } = useWeb3ModalAccount();
  const { open } = useWeb3Modal();
  const { walletProvider } = useWeb3ModalProvider();
  const { disconnect } = useDisconnect();
  const [username, setUsername] = useState(() => storage.getItem('eavesdrop_username') || '');
  const [hasIdentity, setHasIdentity] = useState(false);
  const [inLobby, setInLobby] = useState(false);
  const [inRoom, setInRoom] = useState(false);
  const [rooms, setRooms] = useState([]);
  const [currentRoom, setCurrentRoom] = useState(null);
  const [isCreator, setIsCreator] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(false); // Track if user is a speaker (can transmit)
  const [messages, setMessages] = useState([]);
  const [pitch, setPitch] = useState(-4);
  const [speakerToken, setSpeakerToken] = useState(null);
  const [authType, setAuthType] = useState('wallet'); // 'wallet' or 'social'
  const [autoJoinRoomId, setAutoJoinRoomId] = useState(null);

  // Invite Preview State
  const [invitePreview, setInvitePreview] = useState(null); // { room, token } or null
  const [inviteError, setInviteError] = useState(null);
  const [validatingInvite, setValidatingInvite] = useState(() => {
    // Synchronously check if we should start in validation mode to prevent Login Screen flash
    const params = new URLSearchParams(window.location.search);
    return !!(params.get('room') || params.get('token') || storage.getItem('eavesdrop_pending_room_id'));
  });
  const [showLoginForInvite, setShowLoginForInvite] = useState(false);


  // Login State
  const [isConnecting, setIsConnecting] = useState(false);
  const [showHeadphoneWarning, setShowHeadphoneWarning] = useState(false);
  const [showSocialWarning, setShowSocialWarning] = useState(false);
  const [pendingJoinAction, setPendingJoinAction] = useState(null);
  const [isConnected, setIsConnected] = useState(false); // Track real-time socket connection

  // Confirmation Dialog State
  const [confirmDialog, setConfirmDialog] = useState({ open: false, title: '', message: '', onConfirm: null });
  const openConfirmDialog = (title, message, onConfirm) => {
    setConfirmDialog({ open: true, title, message, onConfirm });
  };
  const closeConfirmDialog = () => {
    setConfirmDialog({ open: false, title: '', message: '', onConfirm: null });
  };
  const handleConfirm = () => {
    if (confirmDialog.onConfirm) confirmDialog.onConfirm();
    closeConfirmDialog();
  };

  // Custom Toast Notification
  const [toast, setToast] = useState({ open: false, msg: '', severity: 'info' });
  const showToast = (msg, severity = 'error') => setToast({ open: true, msg, severity });
  const handleCloseToast = () => setToast({ ...toast, open: false });


  // Environment Config
  const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

  // UI State
  const [showControls, setShowControls] = useState(false);

  // Persistent Synth for Notifications
  const notificationSynth = useRef(null);

  useEffect(() => {
    // Initialize synth once
    notificationSynth.current = new Tone.PolySynth().toDestination();
    notificationSynth.current.volume.value = -8;
    return () => {
      if (notificationSynth.current) notificationSynth.current.dispose();
    };
  }, []);

  // --- SOUND EFFECTS ---
  // --- SOUND EFFECTS ---
  const playJoinSound = useCallback(async () => {
    console.log('[Audio] Join Sound Triggered');
    if (!notificationSynth.current) return;

    // Ensure context is running (browser might suspend it)
    if (Tone.context.state !== 'running') {
      console.log('[Audio] Resuming context for Join...');
      await Tone.context.resume();
    }

    const now = Tone.now();
    notificationSynth.current.triggerAttackRelease("C5", "16n", now);
    notificationSynth.current.triggerAttackRelease("A5", "16n", now + 0.15);
  }, []);

  const playLeaveSound = useCallback(async () => {
    console.log('[Audio] Leave Sound Triggered');
    if (!notificationSynth.current) return;

    if (Tone.context.state !== 'running') {
      await Tone.context.resume();
    }

    const now = Tone.now();
    notificationSynth.current.triggerAttackRelease("E4", "16n", now);
    notificationSynth.current.triggerAttackRelease("B3", "16n", now + 0.15);
  }, []);

  const playReplySound = useCallback(async () => {
    console.log('[Audio] Reply Sound Triggered');
    if (!notificationSynth.current) return;

    if (Tone.context.state !== 'running') {
      await Tone.context.resume();
    }

    const now = Tone.now();
    notificationSynth.current.triggerAttackRelease("C6", "32n", now);
    notificationSynth.current.triggerAttackRelease("E6", "32n", now + 0.1);
  }, []);
  const [openCreateDialog, setOpenCreateDialog] = useState(false);
  const [openPersistenceDialog, setOpenPersistenceDialog] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [isCreating, setIsCreating] = useState(false); // Loading state for creation
  const [createError, setCreateError] = useState(''); // Error message for dialog

  const [isMuted, setIsMuted] = useState(false);
  const [isVoiceTest, setIsVoiceTest] = useState(false);


  // Mobile UI State - ALWAYS CALL HOOKS AT TOP LEVEL


  // Refs
  const isCreatorRef = useRef(false);
  const isSpeakerRef = useRef(false);
  const deviceRef = useRef(null);
  const sendTransportRef = useRef(null);
  const recvTransportRef = useRef(null);
  const producerRef = useRef(null);
  const consumersRef = useRef({});
  const currentRoomRef = useRef(null);
  const localStreamRef = useRef(null);
  const cleanStreamRef = useRef(null);
  const effectRef = useRef(null);
  const micGainRef = useRef(null);
  const monitorGainRef = useRef(null);
  const messagesEndRef = useRef(null);

  const [remoteStreams, setRemoteStreams] = useState([]);
  const [roomStats, setRoomStats] = useState({ speakerCount: 0, listenerCount: 0 });
  const [activeSpeakers, setActiveSpeakers] = useState([]);

  useEffect(() => { isCreatorRef.current = isCreator; }, [isCreator]);
  useEffect(() => { isSpeakerRef.current = isSpeaker; }, [isSpeaker]);
  useEffect(() => { currentRoomRef.current = currentRoom; }, [currentRoom]);



  // --- ACTIONS ---


  const handleWalletLogin = async (address, signature, message, authType = 'wallet') => {
    if (isConnecting) return;
    setIsConnecting(true);

    try {
      await connectToServer();
      await new Promise(resolve => setTimeout(resolve, 100));

      if (!socket || !socket.connected) {
        // Double check connection
        await connectToServer();
        // If still not connected after retry
        if (!socket || !socket.connected) throw new Error('Socket connection failed');
      }

      console.log('[Login] Verifying wallet:', address, 'authType:', authType);

      const response = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('timeout')), 8000);
        socket.emit('login-wallet', { address, signature, message, authType }, (res) => {
          clearTimeout(timeout);
          res ? resolve(res) : reject(new Error('no_response'));
        });
      });

      if (response.success) {
        storage.setItem('eavesdrop_username', response.username);
        storage.setItem('eavesdrop_session_token', response.sessionToken);
        storage.setItem('eavesdrop_auth_type', authType); // Save auth type

        setUsername(response.username);
        setHasIdentity(true);
        setAuthType(authType); // Track auth type in state

        // Show warning for social login users (if not suppressed)
        if (authType === 'social' && !localStorage.getItem('eavesdrop_suppress_social_warning')) {
          setShowSocialWarning(true);
        }

        setShowLoginForInvite(false);
        if (invitePreview) setAutoJoinRoomId(invitePreview.room.id);
      } else {
        showToast(response.error || "Login failed", "error");
      }

    } catch (e) {
      console.error("Wallet Login Failed:", e);
      showToast("Wallet login failed", "error");
    } finally {
      setIsConnecting(false);
    }
  };

  // Global Unlock for Mobile - catches any stray touches to resume audio
  useEffect(() => {
    const unlock = () => {
      if (Tone.context.state !== 'running') Tone.context.resume();
    };
    document.addEventListener('touchstart', unlock, { once: true });
    document.addEventListener('click', unlock, { once: true });
    return () => {
      document.removeEventListener('touchstart', unlock);
      document.removeEventListener('click', unlock);
    };
  }, []);

  // --- VISIBILITY / RECONNECTION LOGIC ---
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        console.log('[App] App returned to foreground. Checking connection...');
        // If socket exists but disconnected, or doesn't exist yet but we have identity/invite
        if (socket && !socket.connected) {
          console.log('[App] Socket disconnected. Reconnecting...');
          try {
            await connectToServer();
            console.log('[App] Reconnection successful');
          } catch (e) {
            console.error('[App] Reconnection failed', e);
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const connectToServer = async () => {
    // If already connected, return resolved Promise immediately
    if (socket && socket.connected) {
      console.log('[Socket] Already connected');
      setIsConnected(true);
      return Promise.resolve();
    }

    // Reuse existing socket instance if it exists but is disconnected
    if (socket) {
      console.log('[Socket] Reusing and connecting existing socket...');
      socket.connect();
    } else {
      // Create new connection
      console.log('[Socket] Connecting to server...');
      const url = serverUrl.startsWith('http') ? serverUrl : `http://${serverUrl}`;

      socket = io(url, {
        transports: ['websocket'],
        timeout: 5000,
        reconnectionAttempts: 5, // Increased attempts
        autoConnect: false
      });

      // Setup listeners FIRST
      setupListeners();

      // THEN connect
      socket.connect();
    }

    // Wait for connection
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        console.error('[Socket] Connection timeout');
        reject(new Error('Connection timeout'));
      }, 5000);

      const onConnect = () => {
        clearTimeout(timeout);
        console.log('[Socket] Connected:', socket.id);
        setIsConnected(true);
        setInLobby(true);
        socket.off('connect', onConnect); // cleanup one-time listener
        resolve();
      };

      const onConnectError = (err) => {
        clearTimeout(timeout);
        // Don't reject purely on error, let it retry, but if we exceed ensure logic above handles it
        // actually for this specific await, we should reject if immediate failure
        console.error('[Socket] Connection error:', err);
        // We generally don't reject immediately on connect_error because it might retry,
        // but for the visual "Connecting..." spinner we might want to know.
        // For now, let the timeout handle "giving up" or the success handle "ok".
      };

      if (socket.connected) {
        onConnect();
        return;
      }

      socket.on('connect', onConnect);
      socket.once('connect_error', onConnectError);
    });
  };

  // --- MEDIASOUP LOGIC ---

  const pendingProducersRef = useRef([]); // process producers after init



  const initMediasoup = async (routerRtpCapabilities, roomId) => {
    try {
      const device = new Device();
      await device.load({ routerRtpCapabilities });
      deviceRef.current = device;
      console.log('Mediasoup Device Loaded:', device.handlerName);

      // Always create a Receive Transport to hear others
      await createRecvTransport(roomId);

      // If speaker, create Send Transport to broadcast
      if (isSpeakerRef.current) {
        await createSendTransport(roomId);
      }

      // Process any producers that arrived while initializing
      if (pendingProducersRef.current.length > 0) {
        console.log(`Processing ${pendingProducersRef.current.length} pending producers...`);
        for (const p of pendingProducersRef.current) {
          await consume(p.producerId, p.producerSocketId, p.producerName);
        }
        pendingProducersRef.current = [];
      }

    } catch (err) {
      console.error('Failed to init Mediasoup:', err);
    }
  };

  const createSendTransport = async (roomId) => {
    return new Promise((resolve, reject) => {
      socket.emit('createWebRtcTransport', { roomId, consumer: false }, async ({ params }) => {
        if (params.error) {
          console.error(params.error);
          return reject(params.error);
        }

        const transport = deviceRef.current.createSendTransport(params);
        sendTransportRef.current = transport;

        transport.on('connect', async ({ dtlsParameters }, callback) => {
          socket.emit('connectTransport', {
            roomId,
            transportId: transport.id,
            dtlsParameters
          });
          callback();
        });

        transport.on('produce', async ({ kind, rtpParameters }, callback) => {
          socket.emit('produce', {
            roomId,
            transportId: transport.id,
            kind,
            rtpParameters
          }, ({ id }) => {
            callback({ id });
          });
        });

        // Now produce audio
        await produceAudio();
        resolve(transport);
      });
    });
  };

  const produceAudio = async () => {
    try {
      // Ensure Tone stream is ready
      if (!localStreamRef.current) {
        console.error("No local stream to produce");
        return;
      }

      const track = localStreamRef.current.getAudioTracks()[0];
      const producer = await sendTransportRef.current.produce({ track });
      producerRef.current = producer;


    } catch (err) {
      console.error("Produce error:", err);
    }
  };

  const createRecvTransport = async (roomId) => {
    return new Promise((resolve, reject) => {
      socket.emit('createWebRtcTransport', { roomId, consumer: true }, async ({ params }) => {
        if (params.error) {
          console.error(params.error);
          return reject(params.error);
        }

        const transport = deviceRef.current.createRecvTransport(params);
        recvTransportRef.current = transport;

        transport.on('connect', async ({ dtlsParameters }, callback) => {
          socket.emit('connectTransport', {
            roomId,
            transportId: transport.id,
            dtlsParameters
          });
          callback();
        });

        // Ready to consume
        console.log("Recv Transport Ready");
        resolve(transport);
      });
    });
  };

  const consume = async (producerId, producerSocketId, producerName) => {
    const roomId = currentRoomRef.current?.id;
    if (!roomId) return console.error("No room ID for consume");

    // QUEUE IF DEVICE NOT READY
    if (!deviceRef.current || !deviceRef.current.loaded || !recvTransportRef.current) {
      console.warn("Device or Transport not ready, queuing consumer...");
      pendingProducersRef.current.push({ producerId, producerSocketId, producerName });
      return;
    }

    const device = deviceRef.current;
    const routerRtpCapabilities = device.rtpCapabilities;

    socket.emit('consume', {
      roomId,
      transportId: recvTransportRef.current.id,
      producerId,
      rtpCapabilities: routerRtpCapabilities
    }, async ({ params }) => {
      if (params.error) return console.error(params.error);

      const consumer = await recvTransportRef.current.consume({
        id: params.id,
        producerId: params.producerId,
        kind: params.kind,
        rtpParameters: params.rtpParameters,
      });

      consumersRef.current[consumer.id] = consumer;

      // Extract MediaStream
      const stream = new MediaStream();
      stream.addTrack(consumer.track);

      console.log(`Consuming audio from ${producerSocketId}`);

      // Add to remote streams for <AudioPlayer>
      setRemoteStreams(prev => [...prev.filter(s => s.id !== producerSocketId), { id: producerSocketId, stream, username: producerName }]);

      await consumer.resume();
    });
  };

  const setupListeners = () => {
    if (!socket) return;

    // Room Count Updates
    socket.off('rooms-update').on('rooms-update', (r) => {
      setRooms(r);
      setCurrentRoom(prev => {
        if (!prev) return null;
        const updated = r.find(room => room.id === prev.id);
        return updated ? { ...prev, ...updated } : prev;
      });
    });



    socket.on('connect', () => {
      console.log('[Socket] Event: Connected');
      setIsConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('[Socket] Event: Disconnected');
      setIsConnected(false);
    });

    // Room Entry (UI)
    socket.off('room-created').on('room-created', ({ roomId, name, speakerToken, creatorAuthType }) => {
      console.log('[ROOM-CREATED] Token received:', speakerToken, 'AuthType:', creatorAuthType);
      const currentUsername = storage.getItem('eavesdrop_username') || username;

      setInRoom(true); setInLobby(false);
      setCurrentRoom({ id: roomId, name, creator: socket.id, creatorName: currentUsername, creatorAuthType: creatorAuthType || 'wallet', listeners: [] });
      setIsCreator(true);
      setIsSpeaker(true); // Creator is always a speaker

      if (speakerToken) {
        setSpeakerToken(speakerToken);
        // Persist token for this room
        storage.setItem(`speaker_token_${roomId}`, speakerToken);
      }

      isCreatorRef.current = true;
      isSpeakerRef.current = true;

      // Add creator to speaker list immediately (will be updated by server's speakers-list event)
      setActiveSpeakers([{ socketId: socket.id, username: currentUsername, userId: currentUsername, pitch: -4 }]);

      // Play join sound for creator entering as speaker
      playJoinSound();

      setMessages([]);
      setOpenCreateDialog(false);
      setIsCreating(false);
      setOpenPersistenceDialog(true); // Show persistence info
    });

    socket.off('room-joined').on('room-joined', async ({ roomId, creatorId, creatorUserId, creatorName, creatorAuthType, name, role, assignedPitch, speakerToken }) => {
      console.log('[ROOM-JOINED] Role received:', role, 'Pitch:', assignedPitch, 'Token:', speakerToken ? 'YES' : 'NO', 'CreatorAuthType:', creatorAuthType);
      setInRoom(true);
      setInLobby(false);

      const roomData = { id: roomId, name, creator: creatorId, creatorUserId, creatorName, creatorAuthType: creatorAuthType || 'wallet' };
      setCurrentRoom(roomData);
      currentRoomRef.current = roomData;

      // Get current user's session to check userId
      // Read from storage to ensure we have the latest value (important when switching wallets)
      const myUserId = storage.getItem('eavesdrop_username') || username;

      // Compare using persistent userId instead of ephemeral socket.id
      // Case-insensitive comparison for wallet addresses
      const amICreator = (creatorUserId && myUserId &&
        creatorUserId.toLowerCase() === myUserId.toLowerCase());
      setIsCreator(amICreator);
      isCreatorRef.current = amICreator;

      // If speaker token is provided (for creator), save it
      if (speakerToken) {
        console.log('[ROOM-JOINED] Saving speaker token for creator');
        setSpeakerToken(speakerToken);
        storage.setItem(`speaker_token_${roomId}`, speakerToken);
      }

      // Clear pending invite state on successful join
      storage.removeItem('eavesdrop_temp_token');
      storage.removeItem('eavesdrop_pending_room_id');

      if (role === 'speaker') {
        console.log('[ROOM-JOINED] Setting up as SPEAKER');
        setIsSpeaker(true);
        isSpeakerRef.current = true;
        setPitch(assignedPitch || 0);

        await setupLocalAudio(assignedPitch || 0);

        // Play join sound for speaker entering (others will hear it via new-producer event)
        playJoinSound();
      } else {
        console.log('[ROOM-JOINED] Setting up as LISTENER');
        setIsSpeaker(false);
        isSpeakerRef.current = false;
      }

      setMessages([]);
    });

    // Handle join failures (room full, invalid token, etc.)
    socket.off('join-failed').on('join-failed', ({ error }) => {
      console.error('[JOIN-FAILED]', error);
      showToast(error || 'Failed to join room', 'error');

      // Clean up any pending state
      storage.removeItem('eavesdrop_temp_token');
      storage.removeItem('eavesdrop_pending_room_id');
      setInvitePreview(null);
      setInviteError(error);

      // Ensure we're back in lobby
      setInRoom(false);
      setInLobby(true);
    });

    socket.off('kicked-as-speaker').on('kicked-as-speaker', () => {
      playLeaveSound();
      showToast("You have been removed as a speaker.", "warning");

      // Remove saved token so we don't try to rejoin as speaker
      if (currentRoomRef.current) {
        storage.removeItem(`speaker_token_${currentRoomRef.current.id}`);
      }

      // Downgrade to listener logic could go here, but for now we leave room to be safe or refresh
      leaveRoom();
    });

    socket.off('speaker-left').on('speaker-left', ({ speakerId }) => {
      // Play sound for everyone when a SPEAKER leaves (event is only emitted for speakers)
      playLeaveSound();
      console.log("Speaker left:", speakerId);
      // Remove from speakers list
      setActiveSpeakers(prev => prev.filter(s => s.socketId !== speakerId));
      // Remove their audio stream
      setRemoteStreams(prev => prev.filter(s => s.id !== speakerId));
    });

    // --- MEDIASOUP EVENTS ---

    // 1. Initialize Device when capabilities received
    socket.off('router-rtp-capabilities').on('router-rtp-capabilities', ({ roomId, rtpCapabilities }) => {
      console.log("Received Router Capabilities for room:", roomId);
      initMediasoup(rtpCapabilities, roomId);
    });

    // 2. New Speaker joining the stage
    socket.off('new-producer').on('new-producer', ({ producerId, producerSocketId, producerName }) => {
      // Play sound for everyone when a SPEAKER joins (event is only emitted for speakers)
      playJoinSound();
      console.log("New Producer Announced:", producerSocketId, producerName);
      consume(producerId, producerSocketId, producerName);
    });

    // Speakers List Update (Source of Truth)
    socket.off('speakers-list').on('speakers-list', (list) => {
      console.log('[Speakers Update]', list);
      // Deduplicate by username for UI just in case
      const unique = [];
      const seen = new Set();
      list.forEach(s => {
        if (!seen.has(s.username)) {
          unique.push(s);
          seen.add(s.username);
        }
      });
      setActiveSpeakers(unique);
    });

    // Chat & System
    // Chat & System
    socket.off('chat-message').on('chat-message', (msg) => {
      setMessages(p => [...p, msg]);
      if (msg.replyTo && msg.replyTo.username === username) {
        playReplySound();
      }
    });

    socket.off('listener-left').on('listener-left', ({ listenerId }) => {
      console.log("Listener left:", listenerId);
      // Remove from active speakers if they were one
      setActiveSpeakers(prev => prev.filter(s => s.socketId !== listenerId));
      // Cleanup consumer if exists
      setRemoteStreams(prev => prev.filter(s => s.id !== listenerId));
    });

    socket.off('room-closed').on('room-closed', () => {
      leaveRoom();
      showToast('Room closed by host', "warning");
    });

    socket.off('speaker-token-updated').on('speaker-token-updated', ({ token }) => {
      console.log("Speaker Token Updated:", token);
      setSpeakerToken(token);
      if (currentRoomRef.current) {
        storage.setItem(`speaker_token_${currentRoomRef.current.id}`, token);
      }
    });

    socket.off('room-stats').on('room-stats', setRoomStats);

  };

  /* --- AUDIO SETUP HELPER --- */
  const setupLocalAudio = async (targetPitch) => {
    try {
      setPitch(targetPitch);

      // 0. Force Low Latency Context if not set
      if (!Tone.context || Tone.context.state === 'closed') {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioContext({ latencyHint: 'interactive' });
        Tone.setContext(ctx);
      }
      await Tone.start();
      if (Tone.context.state !== 'running') await Tone.context.resume();

      // 1. Native getUserMedia with Maximum Speed Settings
      const streamPromise = navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true, // All processing disabled for speed
          noiseSuppression: false,
          autoGainControl: false,
          latency: 0,
          channelCount: 1
        }
      });

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Microphone request timed out')), 15000)
      );

      const stream = await Promise.race([streamPromise, timeoutPromise]);

      // 2. Create Tone-compatible Source from Native Stream
      const micSource = Tone.context.createMediaStreamSource(stream);

      // 3. Minimal Audio Graph for Maximum Speed
      const micGain = new Tone.Gain(2.5); // Boosted
      micGainRef.current = micGain;

      const pitchShift = new Tone.PitchShift({
        pitch: targetPitch,
        windowSize: 0.1,
        delayTime: 0,
        feedback: 0
      });
      effectRef.current = pitchShift;

      // Monitor Gain (for Voice Test)
      const monitorGain = new Tone.Gain(0).toDestination();
      monitorGainRef.current = monitorGain;

      // Connections: Mic → Gain → PitchShift → Monitor/Destination (NO GATE)
      Tone.connect(micSource, micGain);
      micGain.connect(pitchShift);
      pitchShift.connect(monitorGain);

      // WebRTC Destination
      const dest = Tone.context.createMediaStreamDestination();
      pitchShift.connect(dest);
      localStreamRef.current = dest.stream;

      // CLEANUP & RETURN
      cleanStreamRef.current = {
        getTracks: () => {
          stream.getTracks().forEach(t => t.stop());
          return [];
        }
      };

      // RACE CONDITION FIX: If transport is already ready, produce now
      if (sendTransportRef.current) {
        console.log("Transport ready, triggering late produce...");
        produceAudio();
      }

      return true;
    } catch (err) {
      console.error("Audio Setup Failed:", err);
      setCreateError('Microphone access failed.');
      return false;
    }
  };

  const createRoom = async () => {
    if (!newRoomName.trim()) return;
    setIsCreating(true);
    setCreateError('');

    // Speaker 1 (Creator) defaults to -4
    const success = await setupLocalAudio(-4);
    if (!success) {
      setIsCreating(false);
      return;
    }

    // userId is the username itself
    socket.emit('create-room', { roomName: newRoomName, username, userId: username, authType });
  };

  const joinRoom = async (roomId) => {
    // Check connection FIRST
    if (!socket || !socket.connected) {
      console.log('[CLIENT-JOIN] Socket not connected. Attempting to connect...');
      try {
        await connectToServer();
      } catch (e) {
        console.error('[CLIENT-JOIN] Failed to connect before joining:', e);
        showToast("Connection to server lost. Please retry.", "error");
        return;
      }
    }

    // Non-blocking Audio Start
    Tone.start().catch(e => console.log("Audio start requires interaction"));
    if (Tone.context.state !== 'running') {
      // Proceed anyway, global unlock will handle it
    }

    // Retrieve token from temp storage if exists (set by invite flow)
    let token = storage.getItem('eavesdrop_temp_token');

    if (token) {
      console.log('[CLIENT-JOIN] Using invite token');
      // Save token for this room and clean up temp storage
      storage.setItem(`speaker_token_${roomId}`, token);
      storage.removeItem('eavesdrop_temp_token');
      setSpeakerToken(token);
    } else {
      // No temp token ? Check if we have a saved token for this room (re-joining speaker)
      const savedToken = storage.getItem(`speaker_token_${roomId}`);
      if (savedToken) {
        console.log('[CLIENT-JOIN] Using saved speaker token');
        token = savedToken;
        setSpeakerToken(savedToken);
      }
    }

    console.log(`[CLIENT-JOIN] Joining room ${roomId} | token: ${token ? 'YES' : 'NO'} | userId: ${username}`);
    // Pass token (or null) and userId (which is username) - server decides role based on authorization
    socket.emit('join-room', { roomId, username, token: token || null, userId: username });
  };

  const joinFromInvite = async () => {
    if (!invitePreview) return;

    console.log('[INVITE-JOIN] Joining from invite preview');

    // Token is already in temp storage from validation
    // Clear invite preview UI
    setInvitePreview(null);
    setInviteError(null);

    // Join the room (joinRoom will retrieve token from temp storage)
    await joinRoom(invitePreview.room.id);
  };

  const leaveRoom = () => {
    try {
      console.log('[LEAVE-ROOM] Starting cleanup...');

      // MediaSoup Cleanup
      if (sendTransportRef.current) sendTransportRef.current.close();
      if (recvTransportRef.current) recvTransportRef.current.close();
      if (producerRef.current) producerRef.current.close();

      sendTransportRef.current = null;
      recvTransportRef.current = null;
      producerRef.current = null;
      consumersRef.current = {};

      // Audio Cleanup
      if (cleanStreamRef.current) cleanStreamRef.current.getTracks().forEach(t => t.stop());
      if (effectRef.current) effectRef.current.dispose();
      if (micGainRef.current) micGainRef.current.dispose();
      if (monitorGainRef.current) monitorGainRef.current.dispose();

      console.log('[LEAVE-ROOM] Emitting leave-room...');
      if (socket) socket.emit('leave-room');

      console.log('[LEAVE-ROOM] Resetting state...');
      setInRoom(false);
      setInLobby(true);
      setCurrentRoom(null);
      setIsCreator(false);
      setIsSpeaker(false);
      setRemoteStreams([]);
      setActiveSpeakers([]); // Clear speaker list
      setIsMuted(false);
      setIsVoiceTest(false);

      console.log('[LEAVE-ROOM] Cleanup complete');
    } catch (error) {
      console.error('[LEAVE-ROOM] Error during cleanup:', error);
      // Force state reset even if there's an error
      setInRoom(false);
      setInLobby(true);
    }
  };

  // Toggle Handlers
  const toggleMute = () => {
    if (!micGainRef.current) return;
    const next = !isMuted;
    setIsMuted(next);
    micGainRef.current.gain.rampTo(next ? 0 : 1, 0.1);
  };

  const toggleVoiceTest = () => {
    if (!monitorGainRef.current) return;
    const next = !isVoiceTest;
    setIsVoiceTest(next);
    monitorGainRef.current.gain.rampTo(next ? 1 : 0, 0.1);
  };

  const updatePitch = (_, val) => {
    setPitch(val);
    if (effectRef.current) effectRef.current.pitch = val;
  };

  const sendMessage = (text, replyTo = null) => {
    if (!text) return;
    const payload = {
      roomId: currentRoom.id,
      message: text,
      username,
      replyTo: replyTo ? { username: replyTo.username, message: replyTo.text } : null
    };
    socket.emit('send-message', payload);
  };



  // --- ADMIN ACTIONS ---
  const handleKickSpeaker = (targetId, targetName) => {
    openConfirmDialog(
      'Remove Speaker',
      `Are you sure you want to remove ${targetName || 'this speaker'} from the room?`,
      () => {
        socket.emit('kick-speaker', { roomId: currentRoom.id, targetSocketId: targetId });
        showToast('Speaker removed', 'info');
      }
    );
  };



  const handleLogout = async () => {
    try {
      if (socket) {
        socket.disconnect();
        socket = null;
      }

      // Disconnect Web3Modal wallet to prevent auto-reconnect
      await disconnect();

      storage.clear();
      console.log("Storage cleared.");
      window.location.reload();
    } catch (e) {
      console.error("Logout failed", e);
      showToast("Could not clear session. Check browser settings.", "error");
    }
  };

  const handleCopyInvite = () => {
    // iOS Safari requires clipboard writes to originate from a user gesture synchronously.
    // Since we need to wait for the socket response, we use the ClipboardItem + Promise pattern:
    // create the ClipboardItem synchronously (in the click handler) but resolve its content later.
    //
    // HOWEVER: On iOS Safari, this can still fail silently if the user gesture context
    // is broken (e.g. by a menu dismiss re-render). We add multiple fallback layers:
    // 1. ClipboardItem + Promise (preferred, works when gesture context is intact)
    // 2. navigator.clipboard.writeText (works on most browsers but fails without gesture on iOS)
    // 3. execCommand('copy') with hidden textarea (legacy fallback, works everywhere)
    let resolveClipboard;
    const clipboardPromise = new Promise((resolve) => { resolveClipboard = resolve; });

    // Attempt the modern ClipboardItem approach (works on Safari 13.1+)
    const useClipboardItem = typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write;
    let clipboardItemSucceeded = false;

    if (useClipboardItem) {
      const item = new ClipboardItem({ 'text/plain': clipboardPromise });
      navigator.clipboard.write([item])
        .then(() => { clipboardItemSucceeded = true; })
        .catch((err) => {
          console.warn('[COPY-INVITE] ClipboardItem write failed:', err);
          clipboardItemSucceeded = false;
        });
    }

    // Legacy fallback: copy text via hidden textarea + execCommand
    const fallbackCopyToClipboard = (text) => {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
        document.body.appendChild(textarea);

        // iOS-specific: must select via setSelectionRange
        textarea.focus();
        textarea.setSelectionRange(0, text.length);

        const success = document.execCommand('copy');
        document.body.removeChild(textarea);

        if (success) {
          console.log('[COPY-INVITE] execCommand fallback succeeded');
        } else {
          console.warn('[COPY-INVITE] execCommand fallback returned false');
        }
        return success;
      } catch (err) {
        console.error('[COPY-INVITE] execCommand fallback error:', err);
        return false;
      }
    };

    // Request a fresh token from the server (tokens are single-use)
    socket.emit('regenerate-speaker-link', { roomId: currentRoom.id }, (response) => {
      if (response && response.error) {
        console.error('[COPY-INVITE] Server error:', response.error);
        showToast(response.error, 'warning');
        // Resolve with empty to avoid dangling promise
        if (useClipboardItem) resolveClipboard(new Blob([''], { type: 'text/plain' }));
        return;
      }

      if (response && response.token) {
        const token = response.token;
        setSpeakerToken(token);
        storage.setItem(`speaker_token_${currentRoom.id}`, token);

        const link = `${window.location.origin}${window.location.pathname}?room=${currentRoom.id}&token=${token}`;

        console.log('[COPY-INVITE] Generated link with NEW token:', link);

        if (useClipboardItem) {
          // Resolve the pending ClipboardItem with the actual link
          resolveClipboard(new Blob([link], { type: 'text/plain' }));

          // Give ClipboardItem a moment to settle, then verify & fallback if needed
          setTimeout(() => {
            if (!clipboardItemSucceeded) {
              console.warn('[COPY-INVITE] ClipboardItem may have failed, trying writeText fallback...');
              navigator.clipboard.writeText(link).catch(() => {
                console.warn('[COPY-INVITE] writeText also failed, trying execCommand...');
                fallbackCopyToClipboard(link);
              });
            }
          }, 100);
        } else {
          // No ClipboardItem support — try writeText, then execCommand
          navigator.clipboard.writeText(link).catch(() => {
            console.warn('[COPY-INVITE] writeText failed, trying execCommand...');
            fallbackCopyToClipboard(link);
          });
        }
        showToast('Speaker Invite Link Copied!', "success");
      } else {
        console.error('[COPY-INVITE] Failed to get new token');
        showToast('Error: Could not generate invite link', 'error');
        if (useClipboardItem) resolveClipboard(new Blob([''], { type: 'text/plain' }));
      }
    });
  };

  const handleShareRoom = () => {
    // Public Link (no token)
    let link = `${window.location.origin}${window.location.pathname}?room=${currentRoom.id}`;
    navigator.clipboard.writeText(link);
    showToast('Public Room Link Copied!', "success");
  }

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };
  useEffect(scrollToBottom, [messages]);

  useEffect(() => {
    // STEP 1: Parse URL parameters immediately and clean them
    const urlParams = new URLSearchParams(window.location.search);
    const roomParam = urlParams.get('room');
    const tokenParam = urlParams.get('token');

    // Clean URL immediately to prevent re-processing
    if (roomParam || tokenParam) {
      const url = new URL(window.location);
      url.searchParams.delete('token');
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url);
    }

    // STEP 2: Store token/room temporarily if present
    if (tokenParam) {
      storage.setItem('eavesdrop_temp_token', tokenParam);
      console.log('[INVITE] Token saved to temp storage');
    }
    if (roomParam) {
      storage.setItem('eavesdrop_pending_room_id', roomParam);
      console.log('[INVITE] Room ID saved to pending storage');
    }

    // RESOLVE EFFECTIVE VALUES (URL > Storage)
    const effectiveRoomId = roomParam || storage.getItem('eavesdrop_pending_room_id');
    const effectiveToken = tokenParam || storage.getItem('eavesdrop_temp_token');

    // Trigger validation loading for ANY invite
    if (effectiveRoomId) {
      setValidatingInvite(true);
    }

    // STEP 3: Try to auto-restore identity and connect
    const savedUsername = storage.getItem('eavesdrop_username');
    const savedSessionToken = storage.getItem('eavesdrop_session_token');

    // If we have either a saved user OR an invite, we must connect
    const hasSavedUser = savedUsername && savedUsername.trim();
    const hasInvite = !!effectiveRoomId;

    if (hasSavedUser || hasInvite) {
      console.log('[INIT] Connecting to server...');

      connectToServer().then(() => {
        // Global socket is now connected
        if (!socket || !socket.connected) {
          console.error("[INIT] Socket failed to connect");
          setValidatingInvite(false);
          return;
        }

        // --- TRACK A: VALIDATE INVITE (Independent) ---
        if (hasInvite) {
          console.log('[INIT] Validating Invite for room:', effectiveRoomId);

          // Safety Timeout to prevent infinite loading
          const timer = setTimeout(() => {
            console.error('[INIT] Validation Timeout');
            setInviteError('Server is not responding. Please try refreshing.');
            setValidatingInvite(false);
          }, 5000);

          if (effectiveToken) {
            // Speaker Invite
            socket.emit('validate-invite-token', { roomId: effectiveRoomId, token: effectiveToken }, (res) => {
              clearTimeout(timer);
              if (res.valid) {
                console.log('[INIT] Speaker Invite Valid');
                setInvitePreview({ room: res.room, token: effectiveToken });
                setInviteError(null);
              } else {
                console.error('[INIT] Speaker Invite Invalid:', res.error);
                setInviteError(res.error || "Invalid invite link");
                showToast(res.error || "Invalid invite link", 'error');
                storage.removeItem('eavesdrop_temp_token');
                storage.removeItem('eavesdrop_pending_room_id');
              }
              setValidatingInvite(false); // Validation Complete
            });
          } else {
            // Listener Public Link
            socket.emit('get-public-room-info', { roomId: effectiveRoomId }, (res) => {
              clearTimeout(timer);
              if (res && res.success) {
                console.log('[INIT] Public Room Valid');
                setInvitePreview({ room: res.room, token: null });
                setInviteError(null);
              } else {
                console.error('[INIT] Public Room Invalid:', res?.error);
                setInviteError(res?.error || 'Room not found');
                showToast(res?.error || 'Room not found', 'error');
                storage.removeItem('eavesdrop_pending_room_id');
              }
              setValidatingInvite(false); // Validation Complete
            });
          }
        }

        // --- TRACK B: AUTH (Independent) ---
        if (hasSavedUser) {
          console.log('[INIT] Authenticating...');
          // Auto-login logic removed - wallet only
          console.log('[INIT] Legacy auto-login skipped');
          storage.removeItem('eavesdrop_session_token'); // Clear legacy token
        }

      }).catch(err => {
        console.error("[INIT] Critical Error:", err);
        if (effectiveRoomId) {
          setInviteError("Connection to server failed. Please try again.");
        }
        setValidatingInvite(false);
      });

    } else {
      // No user, no invite. Just wait for manual login.
      setValidatingInvite(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // EFFECT: Handle Auto-Join / Pending Actions after Login
  useEffect(() => {
    if (hasIdentity && autoJoinRoomId && socket && socket.connected) {

      // If we already validated this room (Preview visible), just JOIN.
      if (invitePreview && invitePreview.room.id === autoJoinRoomId) {
        console.log("[AUTO-JOIN] Completing pending join from preview");
        joinRoom(autoJoinRoomId);
        setAutoJoinRoomId(null);
        return;
      }

      // Check if we have a speaker token pending (from invite click)
      const hasTempToken = storage.getItem('eavesdrop_temp_token');

      // If we have a temp token, the main invite logic (Step 4) handles it. We do nothing here.
      if (hasTempToken) return;

      // Check if we are a RETURNING SPEAKER (saved token)
      const hasSavedToken = storage.getItem(`speaker_token_${autoJoinRoomId}`);

      if (hasSavedToken) {
        // Returning Speaker -> Join Immediately (Seamless)
        console.log("[AUTO-JOIN] Returning speaker with token, joining immediately.");
        joinRoom(autoJoinRoomId);
        setAutoJoinRoomId(null);
      } else {
        // New Listener (Public Link) -> Validate & Show Preview Card
        console.log("[AUTO-JOIN] New listener request, validating room for preview...");
        setValidatingInvite(true);

        socket.emit('get-public-room-info', { roomId: autoJoinRoomId }, (response) => {
          if (response && response.success) {
            console.log('[AUTO-JOIN] Public room valid! Showing listener preview');
            setInvitePreview({ room: response.room, token: null }); // Listener
            setInviteError(null);
          } else {
            console.error('[AUTO-JOIN] Public room invalid:', response?.error);
            setInviteError(response?.error || 'Room not found');
            showToast(response?.error || 'Room not found', 'error');
          }
          // Clear the pending ID so we don't retry loop
          setAutoJoinRoomId(null);
          setValidatingInvite(false);
        });
      }
    }
  }, [hasIdentity, autoJoinRoomId, inLobby, socket?.connected]); // eslint-disable-line react-hooks/exhaustive-deps





  // ROOM SCREEN
  // --- ROOM RENDER HELPERS ---




  const handleHeadphoneWarningClose = () => {
    setShowHeadphoneWarning(false);
    if (pendingJoinAction) {
      const { type, args } = pendingJoinAction;
      setPendingJoinAction(null);

      if (type === 'create') {
        createRoom(); // Original function uses closure state (newRoomName), so we just call it
      } else if (type === 'join') {
        joinRoom(...args); // Original join params
      }
    }
  };

  const handleCreateRoomRequest = () => {
    const suppressed = localStorage.getItem('eavesdrop_suppress_headphone_warning');
    if (suppressed === 'true') {
      createRoom();
    } else {
      setPendingJoinAction({ type: 'create', args: [] });
      setShowHeadphoneWarning(true);
      setOpenCreateDialog(false); // Close dialog behind it
    }
  };

  const handleJoinRoomRequest = (roomId) => {
    // Determine if we are joining as speaker
    const room = rooms.find(r => r.id === roomId);
    // Use Public Key (creatorUserId) for ownership check
    const isMyRoom = room?.creatorUserId === username;
    const hasToken = storage.getItem(`speaker_token_${roomId}`);
    const isSpeakerJoin = isMyRoom || !!hasToken;

    if (isSpeakerJoin) {
      const suppressed = localStorage.getItem('eavesdrop_suppress_headphone_warning');
      if (suppressed === 'true') {
        joinRoom(roomId);
      } else {
        setPendingJoinAction({ type: 'join', args: [roomId] });
        setShowHeadphoneWarning(true);
      }
    } else {
      // Listener join - no warning needed
      joinRoom(roomId);
    }
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />

      {/* 2. INVITE PREVIEW (Always visible if invitation exists OR ERROR, and not redirecting) */}
      {!validatingInvite && !inRoom && (invitePreview || inviteError) && !showLoginForInvite && (
        <InvitePreview
          invitePreview={invitePreview}
          inviteError={inviteError}
          hasIdentity={hasIdentity}
          onJoin={joinFromInvite}
          onLogin={() => setShowLoginForInvite(true)}
          onCancel={() => {
            setInvitePreview(null);
            setInviteError(null);
            storage.removeItem('eavesdrop_temp_token');
            storage.removeItem('eavesdrop_pending_room_id');
            // Clear URL
            const url = new URL(window.location);
            url.searchParams.delete('token');
            url.searchParams.delete('room');
            window.history.replaceState({}, '', url);
          }}
        />
      )
      }

      {/* 3. IDENTITY SCREEN (Redirect logic or default - but hide if showing invite error) */}
      {
        !validatingInvite && !inRoom && (showLoginForInvite || (!invitePreview && !inviteError && !hasIdentity)) && (
          <IdentityScreen
            theme={theme}
            onWalletLogin={handleWalletLogin}
            isLoading={isConnecting}
          />
        )
      }

      {/* 4. LOADING STATE */}
      {
        validatingInvite && (
          <Box sx={{
            height: '100vh',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            bgcolor: 'background.default',
            color: 'text.primary'
          }}>
            <CircularProgress size={40} thickness={4} />
            <Typography variant="h6" sx={{ ml: 3 }}>Checking invite...</Typography>
          </Box>
        )
      }

      {/* 5. LOBBY */}
      {
        !inRoom && !invitePreview && !validatingInvite && hasIdentity && (
          <LobbyScreen
            username={username}

            onLogout={handleLogout}
            serverUrl={serverUrl}
            onOpenCreate={() => setOpenCreateDialog(true)}
            rooms={rooms}
            onJoinRoom={handleJoinRoomRequest} // Use wrapper
            isConnected={isConnected} // Pass connection state
          />
        )
      }

      {
        inRoom && (
          <RoomView
            theme={theme}
            remoteStreams={remoteStreams}
            activeSpeakers={activeSpeakers}
            currentRoom={currentRoom || currentRoomRef.current}
            onLeave={leaveRoom}
            isSpeaker={isSpeaker}
            roomStats={roomStats}
            onShare={handleShareRoom}
            showControls={showControls}
            onToggleControls={() => setShowControls(p => !p)}
            pitch={pitch}
            onUpdatePitch={updatePitch}
            isMuted={isMuted}
            onToggleMute={toggleMute}
            isCreator={isCreator}
            isVoiceTest={isVoiceTest}
            onToggleVoiceTest={toggleVoiceTest}
            onCopyInvite={handleCopyInvite}
            onDeleteRoom={() => {
              openConfirmDialog(
                'Delete Room',
                'Are you sure you want to delete this room? This action cannot be undone.',
                () => {
                  socket.emit('delete-room', { roomId: currentRoom.id });
                  showToast('Room deleted', 'info');
                }
              );
            }}
            socketId={socket?.id}
            onKickSpeaker={handleKickSpeaker}
            messages={messages}
            username={username}
            sendMessage={sendMessage}
            messagesEndRef={messagesEndRef}
            // Tipping Props
            socket={socket}
            linkedWallet={address}
            walletProvider={walletProvider}
            onConnectWallet={() => open()}
            userAuthType={authType}
          />
        )
      }

      {/* GLOBAL DIALOGS & ALERTS */}
      <CreateRoomDialog
        open={openCreateDialog}
        onClose={() => setOpenCreateDialog(false)}
        isCreating={isCreating}
        error={createError}
        roomName={newRoomName}
        setRoomName={setNewRoomName}
        onCreate={handleCreateRoomRequest} // Use wrapper
      />



      <ConfirmDialog
        open={confirmDialog.open}
        onClose={closeConfirmDialog}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onConfirm={handleConfirm}
      />

      {/* HEADPHONE WARNING DIALOG */}
      <HeadphoneWarning
        open={showHeadphoneWarning}
        onClose={handleHeadphoneWarningClose}
      />

      {/* SOCIAL LOGIN WARNING DIALOG */}
      <SocialLoginWarning
        open={showSocialWarning}
        onClose={() => setShowSocialWarning(false)}
      />

      {/* PERSISTENCE INFO DIALOG */}
      <PersistenceInfoDialog
        open={openPersistenceDialog}
        onClose={() => setOpenPersistenceDialog(false)}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={handleCloseToast}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        TransitionComponent={Slide}
        sx={{ top: 24 }}
      >
        <Alert onClose={handleCloseToast} severity={toast.severity} variant="filled" sx={{ width: '100%', borderRadius: 4, fontWeight: 'bold', boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </ThemeProvider >
  );
}

// Wrap App with Web3ModalProvider

export default function AppWithProvider() {
  return (
    <Web3ModalProvider>
      <App />
    </Web3ModalProvider>
  );
}

