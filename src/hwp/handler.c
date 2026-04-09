#include <string.h>
#include <stdbool.h>
#include <os.h>
#include <ox_bn.h>

#include "handler.h"
#include <hwp.h>
#include "sighash.h"
#include "../globals.h"
#include "../sw.h"
#include "../io.h"
#include "../crypto/fr.h"
#include "../crypto/pallas.h"
#include "../crypto/orchard.h"
#include "../crypto/key.h"
#include "../helper/send_response.h"
#include "../ui/display.h"
#include "../ui/menu.h"

#ifdef ORCHARD

// ---------- Static state ----------

// Byte-by-byte HWP parser (contains HwpFrame with embedded 1024-byte payload).
// APDU chunks are fed directly into the parser, eliminating a separate
// reassembly buffer.
static HwpParser hwp_parser;

static hwp_signer_ctx_t hwp_signer;

// Pending sign request (stored while waiting for user confirmation)
static HwpSignReq hwp_pending_sign;

// Buffer for encoding HWP response frames.
// Max response payload is 96 bytes (FVK_RSP/SIGN_RSP).
// Error payload max is 1+128=129. Frame = 6+129+2 = 137.
static uint8_t hwp_resp[140];

// ---------- Forward declarations ----------

static int hwp_dispatch(const HwpFrame *frame);
static int hwp_handle_fvk_req(const HwpFrame *frame);
static int hwp_handle_tx_output(const HwpFrame *frame);
static int hwp_handle_sign_req(const HwpFrame *frame);
static int hwp_handle_ping(const HwpFrame *frame);
static int hwp_handle_abort(const HwpFrame *frame);
static int hwp_send_response(uint8_t seq, uint8_t msg_type,
                              const uint8_t *payload, uint16_t len);
static int hwp_send_error(uint8_t seq, HwpErrorCode code, const char *msg);
static void hwp_validate_sign(bool approved);

// ---------- APDU entry point ----------

int hwp_handle_apdu(const command_t *cmd) {
    if (cmd->p2 != 0) {
        return io_send_sw(SW_WRONG_P1P2);
    }

    if (cmd->p1 != 0x00 && cmd->p1 != 0x80) {
        return io_send_sw(SW_WRONG_P1P2);
    }

    // Feed each byte from this APDU chunk into the parser
    HwpFeedResult result = HWP_FEED_INCOMPLETE;
    for (uint8_t i = 0; i < cmd->lc; i++) {
        result = hwp_parser_feed(&hwp_parser, cmd->data[i]);
        if (result == HWP_FEED_FRAME_READY) {
            break;
        }
        if (result == HWP_FEED_CRC_ERROR) {
            hwp_parser_init(&hwp_parser);
            return hwp_send_error(0, HWP_ERR_BAD_FRAME, "crc");
        }
        if (result == HWP_FEED_OVERFLOW) {
            hwp_parser_init(&hwp_parser);
            return io_send_sw(SW_WRONG_DATA_LENGTH);
        }
    }

    if (result == HWP_FEED_INCOMPLETE) {
        // More chunks expected
        return io_send_sw(SW_OK);
    }

    // Frame ready - dispatch
    const HwpFrame *frame = &hwp_parser.frame;
    int ret = hwp_dispatch(frame);

    // Reset parser for next frame
    hwp_parser_init(&hwp_parser);

    return ret;
}

// ---------- Message dispatch ----------

static int hwp_dispatch(const HwpFrame *frame) {
    switch (frame->type) {
        case HWP_MSG_PING:
            return hwp_handle_ping(frame);
        case HWP_MSG_FVK_REQ:
            return hwp_handle_fvk_req(frame);
        case HWP_MSG_TX_OUTPUT:
            return hwp_handle_tx_output(frame);
        case HWP_MSG_SIGN_REQ:
            return hwp_handle_sign_req(frame);
        case HWP_MSG_ABORT:
            return hwp_handle_abort(frame);
        default:
            return hwp_send_error(frame->seq, HWP_ERR_INVALID_STATE, "unknown");
    }
}

// ---------- PING -> PONG ----------

static int hwp_handle_ping(const HwpFrame *frame) {
    return hwp_send_response(frame->seq, HWP_MSG_PONG, NULL, 0);
}

// ---------- ABORT ----------

static int hwp_handle_abort(const HwpFrame *frame) {
    (void) frame;
    hwp_signer_reset(&hwp_signer);
    return io_send_sw(SW_OK);
}

// ---------- FVK_REQ -> FVK_RSP ----------

static int hwp_handle_fvk_req(const HwpFrame *frame) {
    derive_default_keys();

    // FVK_RSP payload: ak[32] || nk[32] || rivk[32] = 96 bytes
    // nk and rivk need endian swap (matching GET_OFVK format)
    uint8_t fvk[96];
    memmove(fvk, G_context.orchard_key_info.ak, 32);
    memmove(fvk + 32, G_context.orchard_key_info.nk, 32);
    swap_endian(fvk + 32, 32);
    memmove(fvk + 64, G_context.orchard_key_info.rivk, 32);
    swap_endian(fvk + 64, 32);

    return hwp_send_response(frame->seq, HWP_MSG_FVK_RSP, fvk, 96);
}

// ---------- TX_OUTPUT -> TX_OUTPUT_ACK or ERROR ----------

static int hwp_handle_tx_output(const HwpFrame *frame) {
    HwpTxOutput tx_out;
    if (!hwp_parse_tx_output(frame->payload, frame->payload_len, &tx_out)) {
        return hwp_send_error(frame->seq, HWP_ERR_INVALID_STATE, "bad tx_out");
    }

    hwp_signer_error_t err;

    if (tx_out.output_index == HWP_TX_META_INDEX) {
        err = hwp_signer_feed_meta(&hwp_signer,
                                    tx_out.output_data,
                                    tx_out.output_data_len,
                                    tx_out.total_outputs);
        if (err != HWP_SIGNER_OK) {
            hwp_signer_reset(&hwp_signer);
            return hwp_send_error(frame->seq, HWP_ERR_INVALID_STATE, "bad meta");
        }
        return hwp_send_response(frame->seq, HWP_MSG_TX_OUTPUT_ACK, NULL, 0);
    }

    if (tx_out.output_index < tx_out.total_outputs) {
        err = hwp_signer_feed_action(&hwp_signer,
                                      tx_out.output_data,
                                      tx_out.output_data_len);
        if (err != HWP_SIGNER_OK) {
            hwp_signer_reset(&hwp_signer);
            return hwp_send_error(frame->seq, HWP_ERR_INVALID_STATE, "bad action");
        }
        return hwp_send_response(frame->seq, HWP_MSG_TX_OUTPUT_ACK, NULL, 0);
    }

    // Sighash sentinel (output_index == total_outputs, data = 32-byte sighash)
    if (tx_out.output_data_len != 32) {
        hwp_signer_reset(&hwp_signer);
        return hwp_send_error(frame->seq, HWP_ERR_BAD_SIGHASH, "bad len");
    }

    err = hwp_signer_verify(&hwp_signer, tx_out.output_data);
    if (err == HWP_SIGNER_ERR_SIGHASH_MISMATCH) {
        return hwp_send_error(frame->seq, HWP_ERR_SIGHASH_MISMATCH, "mismatch");
    }
    if (err != HWP_SIGNER_OK) {
        hwp_signer_reset(&hwp_signer);
        return hwp_send_error(frame->seq, HWP_ERR_INVALID_STATE, "verify");
    }

    return hwp_send_response(frame->seq, HWP_MSG_TX_OUTPUT_ACK, NULL, 0);
}

// ---------- SIGN_REQ -> user confirmation -> SIGN_RSP ----------

// Saved seq for async callback response
static uint8_t hwp_sign_seq;

static int hwp_handle_sign_req(const HwpFrame *frame) {
    if (hwp_signer.state != HWP_SIGNER_VERIFIED) {
        return hwp_send_error(frame->seq, HWP_ERR_INVALID_STATE, "not verified");
    }

    if (!hwp_parse_sign_req(frame->payload, frame->payload_len,
                            &hwp_pending_sign)) {
        return hwp_send_error(frame->seq, HWP_ERR_BAD_ALPHA, "bad req");
    }

    // Verify sighash matches the one verified on-device
    uint8_t diff = 0;
    for (int i = 0; i < 32; i++) {
        diff |= hwp_pending_sign.sighash[i] ^ hwp_signer.verified_sighash[i];
    }
    if (diff != 0) {
        return hwp_send_error(frame->seq, HWP_ERR_BAD_SIGHASH, "mismatch");
    }

    hwp_sign_seq = frame->seq;

    // Display fee for user confirmation.
    // The callback hwp_validate_sign handles the actual signing.
    int64_t fee = (int64_t) hwp_pending_sign.fee;
    ui_confirm_hwp_sign(&hwp_validate_sign, fee);

    return 0;  // Response sent by callback
}

static void hwp_validate_sign(bool approved) {
    if (!approved) {
        hwp_send_error(hwp_sign_seq, HWP_ERR_USER_CANCELLED, NULL);
        return;
    }

    ui_display_processing("signing");

    // Reuse do_sign_orchard() which is proven to work.
    // It reads alpha from G_context.alpha (64 bytes, LE input to fv_from_wide)
    // and sighash from G_context.signing_ctx.sapling_sig_hash.
    memset(G_context.alpha, 0, 64);
    memmove(G_context.alpha, hwp_pending_sign.alpha, 32);
    memmove(G_context.signing_ctx.sapling_sig_hash,
            hwp_pending_sign.sighash, 32);

    uint8_t signature[64];
    do_sign_orchard(signature);

    // Recompute rk (do_sign_orchard doesn't return it).
    // Redo the same alpha conversion that do_sign_orchard does internally.
    memset(G_context.alpha, 0, 64);
    memmove(G_context.alpha, hwp_pending_sign.alpha, 32);
    fv_from_wide(G_context.alpha);  // 64-byte LE -> 32-byte BE scalar
    fv_t ask_r;
    fv_add(&ask_r, &G_context.orchard_key_info.ask,
           (fv_t *) G_context.alpha);
    jac_p_t p;
    pallas_base_mult(&p, &SPEND_AUTH_GEN, &ask_r);
    uint8_t rk[32];
    pallas_to_bytes(rk, &p);

    uint8_t payload[96];
    memmove(payload, signature, 64);
    memmove(payload + 64, rk, 32);

    explicit_bzero(&ask_r, sizeof(ask_r));

    hwp_send_response(hwp_sign_seq, HWP_MSG_SIGN_RSP, payload, 96);
    ui_menu_main();
}

// ---------- Response helpers ----------

static int hwp_send_response(uint8_t seq, uint8_t msg_type,
                              const uint8_t *payload, uint16_t len) {
    size_t frame_len = hwp_encode(hwp_resp, seq, msg_type, payload, len);
    return helper_send_response_bytes(hwp_resp, (int) frame_len);
}

static int hwp_send_error(uint8_t seq, HwpErrorCode code, const char *msg) {
    size_t frame_len = hwp_encode_error(hwp_resp, seq, code, msg);
    return helper_send_response_bytes(hwp_resp, (int) frame_len);
}

#endif // ORCHARD
