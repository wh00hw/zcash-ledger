# Eavesdrop

**A safe space for your secrets.** Eavesdrop is a real-time, privacy-first audio room platform with built-in on-chain tipping on Avalanche. Think Clubhouse meets Web3: voice-distorted rooms where listeners can tip speakers in AVAX directly through a smart contract.

## How It Works

### Audio Pipeline

Users join rooms as **listeners** or **speakers**. Audio is routed through a **mediasoup** SFU (Selective Forwarding Unit) running server-side, which handles WebRTC transport negotiation, producer/consumer pairing, and bandwidth management. Each speaker's audio stream is assigned a unique pitch value — the client applies pitch-shifting via **Tone.js** so every voice in the room sounds distinct and anonymized.

### Room Lifecycle

1. A user connects a wallet (via **WalletConnect / Web3Modal**) or uses social login, picks a username, and either creates or joins a room.
2. The server (Express + Socket.IO) manages room state entirely in **Redis**: active users, speakers, chat history, authorized speaker lists, invite tokens, and tipping caches. Rooms can be made persistent (TTLs removed) or left ephemeral (auto-expire after 7 days of inactivity).
3. Speaker authorization is invite-based: the room creator generates single-use tokens, and only token holders can join as speakers.
4. When the creator leaves, the room can be closed and tips withdrawn in a single on-chain transaction.

### Zero-Log Privacy

The server scrubs all IP information from requests on arrival (`x-forwarded-for`, `x-real-ip`, `req.ip`) and disables Express logging. No user IPs are stored or logged at any point.

### Tipping System

Tips flow through the **EavesdropTipping** smart contract deployed on Avalanche. The system is designed so that the server never holds private keys for user operations — it only builds unsigned transactions that clients sign locally.

**Flow:**
1. The client asks the server to prepare the transaction via Socket.IO (`prepare-tip` / `prepare-withdraw`)
2. The server uses ethers.js to encode the contract calldata and returns the unsigned transaction (`to`, `data`, `value`)
3. The client signs and submits the transaction **directly to the smart contract** through the user's connected wallet (`eth_sendTransaction`)
4. Once confirmed, the client notifies the server (`tip-confirmed`) with the txHash so it can update the Redis cache (tip history, leaderboards, totals)
5. The room organizer can close the room and withdraw accumulated tips in a single transaction — the contract automatically deducts a 10% platform fee

The server never holds user funds or private keys. It only acts as a transaction builder and off-chain cache layer.

**Contract features:**
- **UUPS Upgradeable** (OpenZeppelin) — allows contract logic upgrades without redeploying state
- **Lazy room initialization** — rooms are created on-chain only when the first tip arrives, zero gas cost for room creation
- **Deterministic room IDs** — `keccak256(abi.encodePacked(organizer, roomIdentifier))` prevents room hijacking since the ID is bound to the organizer's address
- **ReentrancyGuard + Pausable** — standard security patterns for safe withdrawals and emergency stops
- Minimum tip: 0.001 AVAX
- Platform fee: 10% (1000 basis points), accumulated and batch-withdrawable by the contract owner

## Smart Contract

| | |
|---|---|
| **Network** | Avalanche Fuji C-Chain (Testnet) |
| **Chain ID** | 43113 |
| **Contract Address** | `0x1af620b33652F212A4CA810AE6c299d0A7FC6488` |
| **Solidity** | ^0.8.24 (optimizer enabled, viaIR) |
| **Version** | 2.1.0 |

**Explorer links:**
- [Snowtrace (Fuji Testnet)](https://testnet.snowtrace.io/address/0x1af620b33652F212A4CA810AE6c299d0A7FC6488)
- [Avascan (Fuji Testnet)](https://testnet.avascan.info/blockchain/c/address/0x1af620b33652F212A4CA810AE6c299d0A7FC6488)

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, MUI 7, Framer Motion |
| Audio | mediasoup (SFU), Tone.js (pitch shifting), WebRTC |
| Realtime | Socket.IO |
| Backend | Express, Node.js |
| State | Redis (ioredis) |
| Blockchain | Solidity, Hardhat, ethers.js v6, OpenZeppelin Upgradeable |
| Wallet | WalletConnect v5 / Web3Modal |
| Chain | Avalanche C-Chain (Fuji testnet) |

## Project Structure

```
contracts/          Solidity smart contracts
server/
  index.js          Express + Socket.IO + mediasoup server
  redis-manager.js  Redis state management (sessions, rooms, tipping cache)
  tipping-service.js  On-chain read + unsigned tx builder
src/
  App.jsx           Main app (lobby, room routing, wallet connection)
  context/          Web3Modal provider setup
  components/
    room/           RoomView, RoomHeader, RoomControls, ChatPanel
    lobby/          LobbyScreen, RoomListItem
    dialogs/        CreateRoom, HeadphoneWarning, ConfirmDialog, etc.
    TippingPanel    Tip UI, withdraw flow, bottom sheet
    AudioPlayer     mediasoup consumer + Tone.js pitch processing
```

## Getting Started

### Manual

```bash
# Install dependencies
npm install

# Start Redis
redis-server

# Start the backend (mediasoup + socket.io)
node server/index.js

# Start the frontend (Vite dev server)
npm run dev
```

### Docker (development)

```bash
docker compose -f docker-compose.dev.yml up --build
```

Starts the app container (frontend build + backend) and Redis. Uses `network_mode: host` so mediasoup UDP ports are directly accessible on localhost. The frontend is served at `http://localhost:3000`.

### Docker (production)

```bash
docker compose up --build -d
```

Includes Nginx as reverse proxy with SSL termination via Certbot auto-renewal. Requires setting `MEDIASOUP_ANNOUNCED_IP` to the server's public IP in `.env`.

### Environment

Configure `.env` with:

| Variable | Description |
|---|---|
| `MEDIASOUP_ANNOUNCED_IP` | Public IP for WebRTC (production) |
| `VITE_WALLETCONNECT_PROJECT_ID` | WalletConnect project ID |
| `TIPPING_CONTRACT_ADDRESS` | Deployed tipping contract address |
| `AVAX_RPC_URL` | Avalanche RPC endpoint |
| `JWT_SECRET` | Secret for session tokens |

## License

This project is proprietary software. All rights reserved. Unauthorized copying, modification, distribution, or use of this software, in whole or in part, is strictly prohibited without prior written permission from the author.
