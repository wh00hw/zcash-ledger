# Peer.xyz Onramp Integration

This document describes the "Add funds" feature that lets Eavesdrop users acquire AVAX directly from their browser, without leaving the app. It covers the architecture, constraints, UX states, public APIs, and how to test the flow end-to-end.

## Overview

Users arriving on Eavesdrop without crypto can't tip creators. The onramp bridges that gap: a single "Add funds" action opens a guided dialog that uses [Peer](https://peer.xyz) (via the `@zkp2p/sdk` package and its browser extension) to purchase AVAX with fiat payment methods such as Venmo, Revolut, Wise, or Cash App. AVAX is deposited directly on the user's wallet address — no intermediate custody, no forwarding step.

## Architecture

```
┌──────────────────┐      ┌────────────────────┐      ┌─────────────────────┐
│ AddFundsButton   │─────▶│   OnrampDialog     │─────▶│   peerOnramp.js     │
│ (IdentityScreen, │      │  (state machine,   │      │  (SDK wrapper +      │
│  TippingSheet)   │      │   all UI states)   │      │   env detection)     │
└──────────────────┘      └────────────────────┘      └─────────┬───────────┘
                                                                 │
                                                                 ▼
                                                    ┌────────────────────────┐
                                                    │   @zkp2p/sdk           │
                                                    │  peerExtensionSdk.*    │
                                                    └────────────┬───────────┘
                                                                 │
                                                                 ▼
                                                    ┌────────────────────────┐
                                                    │  Peer browser          │
                                                    │  extension (side       │
                                                    │  panel, zkp2p flow)    │
                                                    └────────────┬───────────┘
                                                                 │
                                                                 ▼
                                                    ┌────────────────────────┐
                                                    │  AVAX deposited on     │
                                                    │  recipientAddress      │
                                                    └────────────────────────┘
```

- `AddFundsButton` is a thin, reusable trigger. It reads the connected wallet (`useWeb3ModalAccount`, `useWeb3ModalProvider`) and owns the dialog's `open` state.
- `OnrampDialog` drives the entire flow through a state machine. It never talks to the SDK directly — it delegates to `peerOnramp.js`.
- `peerOnramp.js` is the only module that imports `@zkp2p/sdk`, making the dependency easy to replace or mock.

## Entry points

| Location | Variant | When visible |
|---|---|---|
| `IdentityScreen` (below "Sign In with Wallet") | `link` | After the wallet has connected, but signup/sign-in may still be in progress. Copy: *"New to crypto? Add funds to get started."* |
| `TippingBottomSheet` (below Custom Amount row) | `link` | While the sheet is open and a wallet is linked. Copy: *"Need AVAX? Add funds"* |

Both entry points render an instance of `AddFundsButton`, which internally mounts its own `OnrampDialog`.

## Constraints & compatibility

| Constraint | Reason | Behavior in UI |
|---|---|---|
| **Desktop only** | The Peer extension is not available on mobile browsers. | Dialog state `mobile_unsupported` — shows a "Copy link to open on desktop" button. |
| **Chromium-only** | Extension ships for Chrome/Brave/Edge; not Safari/Firefox. | Dialog state `browser_unsupported` — instructs the user to switch browser. |
| **Avalanche mainnet (43114) only** | Peer does not support Avalanche Fuji testnet. | Dialog state `wrong_network` — exposes a one-click "Switch to Avalanche" button that calls `wallet_switchEthereumChain` (auto-adds the chain if missing via `wallet_addEthereumChain`). |
| **Extension must be installed** | Required by Peer. | Dialog state `needs_install` — opens the Chrome Web Store via `openPeerExtensionInstallPage`. |
| **Extension must be authorized** | User-consent step handled by Peer. | Dialog state `needs_connection` — triggers `peerExtensionSdk.requestConnection()`. |

The detection logic lives in [`src/utils/peerOnramp.js`](../src/utils/peerOnramp.js) (`detectEnvironment`, `isEnvironmentSupported`).

## Dialog state machine

`OnrampDialog` runs through one of the states below at any given time. Transitions are recomputed on open and after each user action.

| State | Trigger | UI |
|---|---|---|
| `checking` | Dialog opens, or recheck after install. | Spinner + "Checking requirements…" |
| `mobile_unsupported` | `detectEnvironment().platform === 'mobile'` | Error icon + "Copy link to open on desktop" |
| `browser_unsupported` | Browser is not Chromium. | Suggests switching browser. |
| `wrong_network` | `chainId !== 43114`. | "Switch to Avalanche" button. |
| `needs_install` | `getState() === 'needs_install'` | "Install Peer" → Chrome Web Store + "I've already installed it" recheck. |
| `needs_connection` | `getState() === 'needs_connection'` | "Connect" → `requestConnection()`. |
| `form` | Environment + network + extension all OK. | Amount input, fiat currency selector (USD/EUR), optional payment method, wallet address readout, "Start purchase" button. Dev builds also show a "Try first on the Peer demo" link. |
| `waiting` | After `startOnramp()` is called. | Pulsing extension icon, "Complete the purchase in Peer →". |
| `bridge_pending` | Fulfillment received with `bridge.required === true`. | Tracking link (if provided) + "Done" button. |
| `success` | Fulfillment received without bridge. | Success icon + "AVAX is landing on your wallet." |
| `error` | `startOnramp()` threw or network switch failed. | Error icon + message + "Try again". |

The fulfillment callback (`peerExtensionSdk.onIntentFulfilled`) is subscribed while the dialog is mounted; on success it transitions to `success` or `bridge_pending` and calls the optional `onSuccess` prop.

## Public API — `src/utils/peerOnramp.js`

```js
// Constants
SUPPORTED_CHAIN_ID      // 43114
SUPPORTED_CHAIN_HEX     // '0xa86a'
SUPPORTED_CHAIN_NAME    // 'Avalanche'
PEER_AVAX_TOKEN         // '43114:0x0000000000000000000000000000000000000000'
PEER_DEMO_URL           // 'https://demo.peer.xyz'
PAYMENT_PLATFORMS       // [{ id, label }]
FIAT_CURRENCIES         // ['USD', 'EUR']

// Environment detection
detectEnvironment()        // -> { platform: 'desktop'|'mobile'|'unknown', browser: 'chromium'|'other' }
isEnvironmentSupported()   // -> boolean

// Extension lifecycle (thin wrappers over @zkp2p/sdk)
getExtensionState()        // -> Promise<'needs_install'|'needs_connection'|'ready'>
openInstallPage()          // opens the Chrome Web Store
requestConnection()        // -> Promise<boolean>  (user approval)

// Onramp
startOnramp(params)        // passes params to peerExtensionSdk.onramp(...)
subscribeFulfilled(cb)     // -> unsubscribe()

// Utility
getChainName(chainId)      // human-readable chain name for error messages
```

### `startOnramp` parameters

The dialog builds params like:

```js
startOnramp({
    referrer: 'Eavesdrop',
    referrerLogo: `${window.location.origin}/logo.svg`,
    inputCurrency: 'USD' | 'EUR',
    inputAmount: '10',
    paymentPlatform: 'venmo' | 'revolut' | 'wise' | 'cash_app' | undefined,
    toToken: '43114:0x0000000000000000000000000000000000000000',
    recipientAddress: address
});
```

`amountUsdc` and `intentHash` are also supported by the SDK but not used here — see `@zkp2p/sdk` types for the full shape.

## Social vs wallet users

Eavesdrop supports two login paths (wallet-based and email/social through Reown's embedded wallets). Both return an Ethereum address via `useWeb3ModalAccount().address`, and Peer deposits AVAX on that address identically in either case. The funds are the user's property and exportable through the Reown dashboard.

Tipping and withdrawals are enabled for both auth types — the server accepts any valid `eth_sendTransaction` from the linked wallet. The earlier cosmetic block on social tipping (previously in `RoomView.jsx` and a dedicated `SocialLoginWarning` dialog) has been removed so that social users can send and receive tips the same way as wallet users.

## Balance-aware CTAs

The "Add funds" prompts are surfaced based on the connected wallet's AVAX balance via the [`useAvaxBalance`](../src/utils/useAvaxBalance.js) hook (polls every 30s, refreshes on window focus and after a successful onramp):

- **IdentityScreen** — the "New to crypto? Add funds to get started" caption appears only when the balance is exactly zero (i.e., a fresh wallet). Users who already have AVAX don't see it on login.
- **TippingBottomSheet** — always shows the current balance next to the Custom Amount label. When the balance is below the minimum tip (0.001 AVAX), the inline "Add funds" link is replaced by a highlighted banner ("You don't have enough AVAX to tip."). Above that threshold, a discreet "Need more AVAX?" link remains available.

Both entry points pass `refresh` from the hook as the `onSuccess` callback of `AddFundsButton`, so the UI updates as soon as the purchase intent is fulfilled.

## Testing guide

Peer does **not** expose a sandbox or testnet. End-to-end testing uses Peer's real infrastructure.

### Preparation

1. Install the Peer extension (≥ v0.4.9) from the Chrome Web Store in Chrome or Brave.
2. Have a wallet on Avalanche mainnet (can be empty).
3. Have ~$5-10 available in one of Peer's supported payment methods (Venmo / Revolut / Wise / Cash App).

### Recommended pre-flight

Before testing the Eavesdrop integration, validate your extension + payment method on Peer's own demo:

```
https://demo.peer.xyz
```

If that works end-to-end, any later failure on Eavesdrop is integration-related, not environment-related. The dialog includes a dev-only shortcut ("Try first on the Peer demo") to open this page when `import.meta.env.DEV === true`.

### Test matrix

| Scenario | Expected behavior |
|---|---|
| Chrome desktop, extension connected, wallet on mainnet | Dialog jumps straight to `form`. Starting the purchase opens the Peer side panel. Completion transitions dialog to `success`. |
| Social (email) login on the above | Same flow; funds arrive on the embedded wallet address. Verify via Reown dashboard or a block explorer. |
| Wallet on Fuji (43113) | Dialog shows `wrong_network` with a "Switch to Avalanche" button; switching transitions to `form`. |
| iPhone / Android / mobile Chrome | Dialog shows `mobile_unsupported` with a "Copy link" action. |
| Firefox / Safari desktop | Dialog shows `browser_unsupported`. |
| Clean Chrome (no extension) | Dialog shows `needs_install`. "Install Peer" opens the store. "I've already installed it" triggers a recheck. |
| Extension installed but not authorized | Dialog shows `needs_connection`. "Connect" opens Peer's permission prompt. |
| User closes dialog during `waiting` | Peer extension's own notification still fires. The Eavesdrop toast/snackbar is not currently wired globally — this is a planned follow-up if needed. |
| Output requires bridging | Dialog transitions to `bridge_pending` with a tracking link (if provided by the fulfillment payload). |

### Commands

```bash
npm run lint     # no warnings expected
npm run build    # clean production build
npm run dev      # local dev server with the dev-only demo link visible
```

## Troubleshooting

- **"Extension not detected"** — check `chrome://extensions`, confirm Peer is enabled, then reload the page.
- **Wrong-network state persists after switching** — `useWeb3ModalAccount` may lag for a beat while Web3Modal re-reads the provider. The dialog will self-recover on reopen; if it doesn't, disconnect and reconnect the wallet.
- **Onramp button does nothing** — check the browser console for `[peerOnramp]` errors. `peerExtensionSdk.onramp()` is fire-and-forget and does not throw on its own.
- **Fulfillment callback never fires** — `@zkp2p/sdk`'s `onIntentFulfilled` only emits once an intent is completed by a zkp2p maker. For unfulfilled/cancelled intents, nothing is emitted. The dialog's "Close" action handles this gracefully.
- **Dialog closes unexpectedly on click** — check that the backdrop dismissal behavior hasn't been overridden; MUI's default `onClose` fires on both Escape and backdrop click.

## Future work

- Deploy the Eavesdrop tipping contract on Avalanche mainnet so the onramp feature is fully end-to-end useful (today it only makes sense for users who plan to move their AVAX elsewhere).
- Global toast/snackbar fired from a higher level than the dialog, so users who close mid-flow still get confirmation in the app.
- Offramp integration for creators who want to cash out earnings directly via Peer.
- Mobile support once Peer ships a non-extension flow (redirect URL or mobile SDK).
- Balance display next to the tipping amount, plus a "you need ~X more AVAX" hint tied directly into the onramp CTA.
- i18n — all strings are English today; the onramp module is self-contained and easy to translate when an i18n layer lands.
