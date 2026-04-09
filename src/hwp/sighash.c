#include <string.h>
#include <os.h>
#include <lcx_blake2.h>
#include "sighash.h"

/**
 * Action data layout (820 bytes):
 *   cv_net[32]          @ 0
 *   nullifier[32]       @ 32
 *   rk[32]              @ 64
 *   cmx[32]             @ 96
 *   ephemeral_key[32]   @ 128
 *   enc_ciphertext[580] @ 160
 *   out_ciphertext[80]  @ 740
 */
#define OFF_CV_NET       0
#define OFF_NULLIFIER    32
#define OFF_RK           64
#define OFF_CMX          96
#define OFF_EPK          128
#define OFF_ENC          160
#define OFF_OUT          740
#define LEN_ENC          580
#define LEN_OUT          80

// Sub-digest split points within enc_ciphertext[580]
#define ENC_COMPACT_LEN  52    // enc[0..52]
#define ENC_MEMO_START   52    // enc[52..564]
#define ENC_MEMO_LEN     512
#define ENC_TAIL_START   564   // enc[564..580]
#define ENC_TAIL_LEN     16

void hwp_signer_init(hwp_signer_ctx_t *ctx) {
    memset(ctx, 0, sizeof(hwp_signer_ctx_t));
    ctx->state = HWP_SIGNER_IDLE;
}

void hwp_signer_reset(hwp_signer_ctx_t *ctx) {
    hwp_signer_init(ctx);
}

/**
 * Parse 125-byte wire-format metadata into hwp_tx_meta_t.
 * All multi-byte fields are little-endian.
 */
static bool parse_tx_meta(const uint8_t *data, size_t len, hwp_tx_meta_t *meta) {
    if (len < 125) {
        return false;
    }

    const uint8_t *p = data;

    memmove(&meta->version, p, 4);              p += 4;
    memmove(&meta->version_group_id, p, 4);     p += 4;
    memmove(&meta->consensus_branch_id, p, 4);  p += 4;
    memmove(&meta->lock_time, p, 4);            p += 4;
    memmove(&meta->expiry_height, p, 4);        p += 4;
    meta->orchard_flags = *p;                    p += 1;
    memmove(&meta->value_balance, p, 8);         p += 8;
    memmove(meta->anchor, p, 32);                p += 32;
    memmove(meta->transparent_sig_digest, p, 32); p += 32;
    memmove(meta->sapling_digest, p, 32);

    return true;
}

hwp_signer_error_t hwp_signer_feed_meta(hwp_signer_ctx_t *ctx,
                                         const uint8_t *meta_data,
                                         size_t meta_len,
                                         uint16_t total_actions) {
    if (ctx->state != HWP_SIGNER_IDLE) {
        return HWP_SIGNER_ERR_BAD_STATE;
    }

    if (!parse_tx_meta(meta_data, meta_len, &ctx->tx_meta)) {
        return HWP_SIGNER_ERR_BAD_META;
    }

    ctx->actions_expected = total_actions;
    ctx->actions_received = 0;

    // Initialize the three action sub-digest hashers
    cx_blake2b_init2_no_throw(&ctx->actions_state.compact_ctx, 256,
                              NULL, 0,
                              (uint8_t *) "ZTxIdOrcActCHash", 16);

    cx_blake2b_init2_no_throw(&ctx->actions_state.memos_ctx, 256,
                              NULL, 0,
                              (uint8_t *) "ZTxIdOrcActMHash", 16);

    cx_blake2b_init2_no_throw(&ctx->actions_state.noncompact_ctx, 256,
                              NULL, 0,
                              (uint8_t *) "ZTxIdOrcActNHash", 16);

    ctx->state = HWP_SIGNER_RECEIVING_ACTIONS;
    return HWP_SIGNER_OK;
}

hwp_signer_error_t hwp_signer_feed_action(hwp_signer_ctx_t *ctx,
                                           const uint8_t *action_data,
                                           size_t action_len) {
    if (ctx->state != HWP_SIGNER_RECEIVING_ACTIONS) {
        return HWP_SIGNER_ERR_BAD_STATE;
    }

    if (action_len != 820) {
        return HWP_SIGNER_ERR_BAD_ACTION;
    }

    if (ctx->actions_received >= ctx->actions_expected) {
        return HWP_SIGNER_ERR_BAD_STATE;
    }

    cx_hash_t *compact_h = (cx_hash_t *) &ctx->actions_state.compact_ctx;
    cx_hash_t *memos_h   = (cx_hash_t *) &ctx->actions_state.memos_ctx;
    cx_hash_t *noncomp_h = (cx_hash_t *) &ctx->actions_state.noncompact_ctx;

    // Compact sub-digest: nullifier || cmx || ephemeral_key || enc[0..52]
    cx_hash(compact_h, 0, action_data + OFF_NULLIFIER, 32, NULL, 0);
    cx_hash(compact_h, 0, action_data + OFF_CMX, 32, NULL, 0);
    cx_hash(compact_h, 0, action_data + OFF_EPK, 32, NULL, 0);
    cx_hash(compact_h, 0, action_data + OFF_ENC, ENC_COMPACT_LEN, NULL, 0);

    // Memos sub-digest: enc[52..564]
    cx_hash(memos_h, 0, action_data + OFF_ENC + ENC_MEMO_START, ENC_MEMO_LEN, NULL, 0);

    // Noncompact sub-digest: cv_net || rk || enc[564..580] || out_ciphertext
    cx_hash(noncomp_h, 0, action_data + OFF_CV_NET, 32, NULL, 0);
    cx_hash(noncomp_h, 0, action_data + OFF_RK, 32, NULL, 0);
    cx_hash(noncomp_h, 0, action_data + OFF_ENC + ENC_TAIL_START, ENC_TAIL_LEN, NULL, 0);
    cx_hash(noncomp_h, 0, action_data + OFF_OUT, LEN_OUT, NULL, 0);

    ctx->actions_received++;
    return HWP_SIGNER_OK;
}

hwp_signer_error_t hwp_signer_verify(hwp_signer_ctx_t *ctx,
                                      const uint8_t *expected_sighash) {
    if (ctx->state != HWP_SIGNER_RECEIVING_ACTIONS) {
        return HWP_SIGNER_ERR_BAD_STATE;
    }

    if (ctx->actions_received != ctx->actions_expected) {
        return HWP_SIGNER_ERR_BAD_STATE;
    }

    // Finalize the three action sub-digests
    uint8_t compact_digest[32], memos_digest[32], noncompact_digest[32];
    cx_hash((cx_hash_t *) &ctx->actions_state.compact_ctx,
            CX_LAST, NULL, 0, compact_digest, 32);
    cx_hash((cx_hash_t *) &ctx->actions_state.memos_ctx,
            CX_LAST, NULL, 0, memos_digest, 32);
    cx_hash((cx_hash_t *) &ctx->actions_state.noncompact_ctx,
            CX_LAST, NULL, 0, noncompact_digest, 32);

    // Compute orchard_digest = BLAKE2b-256("ZTxIdOrchardHash",
    //   compact_digest || memos_digest || noncompact_digest ||
    //   flags[1] || value_balance[8] || anchor[32])
    cx_blake2b_t hasher;
    cx_hash_t *ph;

    cx_blake2b_init2_no_throw(&hasher, 256, NULL, 0,
                              (uint8_t *) "ZTxIdOrchardHash", 16);
    ph = (cx_hash_t *) &hasher;
    cx_hash(ph, 0, compact_digest, 32, NULL, 0);
    cx_hash(ph, 0, memos_digest, 32, NULL, 0);
    cx_hash(ph, 0, noncompact_digest, 32, NULL, 0);
    cx_hash(ph, 0, &ctx->tx_meta.orchard_flags, 1, NULL, 0);
    cx_hash(ph, 0, (uint8_t *) &ctx->tx_meta.value_balance, 8, NULL, 0);
    uint8_t orchard_digest[32];
    cx_hash(ph, CX_LAST, ctx->tx_meta.anchor, 32, orchard_digest, 32);

    // Compute header_digest = BLAKE2b-256("ZTxIdHeadersHash",
    //   version[4] || version_group_id[4] || consensus_branch_id[4] ||
    //   lock_time[4] || expiry_height[4])
    cx_blake2b_init2_no_throw(&hasher, 256, NULL, 0,
                              (uint8_t *) "ZTxIdHeadersHash", 16);
    ph = (cx_hash_t *) &hasher;
    cx_hash(ph, 0, (uint8_t *) &ctx->tx_meta.version, 4, NULL, 0);
    cx_hash(ph, 0, (uint8_t *) &ctx->tx_meta.version_group_id, 4, NULL, 0);
    cx_hash(ph, 0, (uint8_t *) &ctx->tx_meta.consensus_branch_id, 4, NULL, 0);
    cx_hash(ph, 0, (uint8_t *) &ctx->tx_meta.lock_time, 4, NULL, 0);
    uint8_t header_digest[32];
    cx_hash(ph, CX_LAST, (uint8_t *) &ctx->tx_meta.expiry_height, 4,
            header_digest, 32);

    // Compute sighash = BLAKE2b-256("ZcashTxHash_" || branch_id[4 LE],
    //   header_digest || transparent_sig_digest || sapling_digest || orchard_digest)
    uint8_t sighash_personal[16];
    memmove(sighash_personal, "ZcashTxHash_", 12);
    memmove(sighash_personal + 12, &ctx->tx_meta.consensus_branch_id, 4);

    cx_blake2b_init2_no_throw(&hasher, 256, NULL, 0,
                              sighash_personal, 16);
    ph = (cx_hash_t *) &hasher;
    cx_hash(ph, 0, header_digest, 32, NULL, 0);
    cx_hash(ph, 0, ctx->tx_meta.transparent_sig_digest, 32, NULL, 0);
    cx_hash(ph, 0, ctx->tx_meta.sapling_digest, 32, NULL, 0);

    uint8_t computed_sighash[32];
    cx_hash(ph, CX_LAST, orchard_digest, 32, computed_sighash, 32);

    PRINTF("HWP computed sighash: %.*H\n", 32, computed_sighash);
    PRINTF("HWP expected sighash: %.*H\n", 32, expected_sighash);

    // Constant-time comparison
    uint8_t diff = 0;
    for (int i = 0; i < 32; i++) {
        diff |= computed_sighash[i] ^ expected_sighash[i];
    }

    if (diff != 0) {
        hwp_signer_reset(ctx);
        return HWP_SIGNER_ERR_SIGHASH_MISMATCH;
    }

    memmove(ctx->verified_sighash, computed_sighash, 32);
    ctx->state = HWP_SIGNER_VERIFIED;
    return HWP_SIGNER_OK;
}
