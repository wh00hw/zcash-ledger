# Zcash Ledger App — HWP v2 Fork

A Ledger hardware wallet application for Zcash supporting Transparent, Sapling, and Orchard shielded transactions.

This is a fork of [Hanh Huynh Huu's zcash-ledger](https://github.com/nicola/zcash-ledger) with added support for the **HWP v2 (Hardware Wallet Protocol)** used by [zcash-hw-wallet-sdk](https://github.com/nicola/zcash-hw-signer). The HWP v2 integration enables Orchard transaction signing through the PCZT workflow, where the companion handles proof generation and the device performs secure RedPallas signatures with on-device sighash verification.

## What's Changed from Upstream

Hanh's original app uses a custom multi-step APDU protocol (32 commands) where the companion builds the transaction incrementally on the device. This fork adds a second protocol entry point (**INS=0x40**) that speaks HWP v2, enabling communication with `zcash-hw-wallet-sdk`.

### Added Files

| File | Purpose |
|------|---------|
| `src/hwp/handler.c` | APDU chunk reassembly, HWP message dispatch, signing via `do_sign_orchard()` |
| `src/hwp/sighash.c` | On-device ZIP-244 sighash verification using Ledger SDK `cx_blake2b_t` |
| `src/hwp/hwp_lib.c` | Compiles `hwp.c` from libzcash-orchard-c (frame codec, CRC-16, parsing) |
| `lib/libzcash-orchard-c` | Git submodule — only `hwp.c` is compiled, no crypto from the lib |

### Modified Files

| File | Change |
|------|--------|
| `src/types.h` | Added `HWP_MSG = 0x40` to command enum |
| `src/apdu/dispatcher.c` | Added `case HWP_MSG` routing to `hwp_handle_apdu()` |
| `src/ui/display.h` | Added `ui_confirm_hwp_sign()` declaration |
| `src/ui/bagl_display.c` | Added `ui_confirm_hwp_sign()` implementation |
| `Makefile` | Added `-Ilib/libzcash-orchard-c/include` to CFLAGS |

### What's NOT Changed

All of Hanh's cryptographic implementations are used as-is:

- Pallas curve arithmetic (`pallas.c`) with Ledger SDK hardware acceleration (`cx_bn_*`)
- RedPallas signing (`pallas_sign`)
- Sinsemilla hash (`sinsemilla.c`)
- Key derivation (`orchard.c`, `key.c`, `fr.c`)
- Blake2b/s via Ledger SDK
- Transparent and Sapling pools
- The original APDU protocol (INS 0x03–0x30) — fully intact and functional

## HWP v2 Protocol

The companion SDK wraps HWP frames inside standard Ledger APDUs:

```
CLA=0xE0  INS=0x40  P1=0x80(more)/0x00(last)  P2=0x00
```

Large frames (up to 1032 bytes) are chunked into 250-byte APDU segments. The device reassembles them using `libzcash-orchard-c`'s byte-by-byte parser.

### Signing Flow

```
Companion (SDK)              Ledger Device (INS=0x40)
    |                             |
    |── FVK_REQ ─────────────────>|  derive_default_keys()
    |<──────────────── FVK_RSP ──|  ak || nk || rivk (96 bytes)
    |                             |
    |── TX_OUTPUT (metadata) ────>|  init 3 blake2b hashers
    |<───────── TX_OUTPUT_ACK ───|
    |── TX_OUTPUT (action 0) ────>|  incremental hash
    |<───────── TX_OUTPUT_ACK ───|
    |── TX_OUTPUT (action N) ────>|  ...
    |<───────── TX_OUTPUT_ACK ───|
    |── TX_OUTPUT (sighash) ─────>|  finalize ZIP-244, compare
    |<───────── TX_OUTPUT_ACK ───|  (or ERROR if mismatch)
    |                             |
    |── SIGN_REQ ────────────────>|  user confirms fee on screen
    |<──────────────── SIGN_RSP ─|  sig[64] || rk[32]
```

**On-device sighash verification**: the device independently computes the ZIP-244 sighash from the streamed action data and compares it against the companion's value. This prevents a compromised companion from forging a valid sighash.

**Signing**: uses Hanh's `do_sign_orchard()` directly. The 32-byte LE alpha from the SDK is zero-padded to 64 bytes and passed through `fv_from_wide()` (Hanh's LE→BE scalar conversion) before the modular addition with `ask`.

## Supported Devices

| Device | Transparent | Sapling | Orchard | HWP v2 |
|--------|:-----------:|:-------:|:-------:|:------:|
| Nano S | Yes | Yes | — | — |
| Nano S+ | Yes | Yes | Yes | Yes |
| Nano X | Yes | Yes | Yes | Yes |
| Stax | — | — | — | — |

Orchard and HWP v2 require the `ORCHARD` compile flag (enabled for Nano S+ and X).

## Installation

### Prerequisites

- Docker
- Ledger Nano S+ with firmware >= 1.5.0
- A custom CA keypair installed on the device ([setup guide](https://developers.ledger.com/docs/embedded-app/pin-bypass))

### Build & Install

```bash
# Build
docker run --rm -v $(pwd):/app -w /app \
  ghcr.io/ledgerhq/ledger-app-builder/ledger-app-builder:latest \
  bash -c "BOLOS_SDK=/opt/nanosplus-secure-sdk make clean && BOLOS_SDK=/opt/nanosplus-secure-sdk make"

# Install (device must be on dashboard, not inside an app)
source /path/to/venv/bin/activate
export SCP_PRIVKEY=<your_ca_private_key_hex>

python3 -m ledgerblue.loadApp \
  --targetId 0x33100004 \
  --apiLevel 25 \
  --tlv \
  --appName "Zcash" \
  --appVersion "0.20.0" \
  --appFlags 0x000 \
  --dataSize 0 \
  --fileName bin/app.hex \
  --curve secp256k1 \
  --path "44'/133'"
```

Approve the installation on the device when prompted.

### Updating

Delete the old app first, then install:

```bash
python3 -m ledgerblue.deleteApp --targetId 0x33100004 --appName "Zcash"
# Then run the loadApp command above
```

## Performance

| Operation | Duration |
|-----------|----------|
| Orchard key derivation | ~90 seconds |
| Orchard action signing | ~90 seconds |
| Sapling key derivation | ~30 seconds |
| Sapling output | ~75 seconds |

Keys are derived once per session. The first operation after opening the app includes key derivation time. Signing runs in constant time to prevent side-channel attacks.

## Security

- The spending key (`ask`) never leaves the device
- Locked to Zcash derivation path `44'/133'` — cannot access other coins
- ZIP-244 sighash is independently verified on-device (HWP v2)
- RedPallas signatures use constant-time Pallas scalar multiplication
- Stack canary protection on Nano S

## Credits

- **Hanh Huynh Huu** — original Zcash Ledger app, all cryptographic implementations, funded by a [Zcash community grant](https://zcashgrants.org/gallery/25215916-53ea-4041-a3b2-6d00c487917d/35722316/)
- **libzcash-orchard-c** — HWP v2 protocol codec (frame encoding, CRC-16, message parsing)
- **zcash-hw-wallet-sdk** — companion Rust SDK for PCZT-based hardware wallet signing

## License

Apache License 2.0 — same as the upstream project.
