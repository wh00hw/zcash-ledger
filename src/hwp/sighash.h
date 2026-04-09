#pragma once

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <lcx_blake2.h>

/**
 * On-device ZIP-244 sighash verification for HWP v2.
 *
 * The signing context enforces that ZIP-244 sighash is verified
 * before any signing operation is allowed. This prevents a
 * compromised companion from forging a valid sighash.
 *
 * Flow:
 *   1. hwp_signer_init()
 *   2. hwp_signer_feed_meta()    -> state: RECEIVING_ACTIONS
 *   3. hwp_signer_feed_action()  x N
 *   4. hwp_signer_verify()       -> state: VERIFIED (or error)
 *   5. hwp_signer_sign()         -> only if VERIFIED
 */

/**
 * Signer state machine.
 */
typedef enum {
    HWP_SIGNER_IDLE,               // Waiting for metadata
    HWP_SIGNER_RECEIVING_ACTIONS,  // Metadata received, collecting actions
    HWP_SIGNER_VERIFIED,           // Sighash verified, signing allowed
} hwp_signer_state_t;

/**
 * Signer error codes.
 */
typedef enum {
    HWP_SIGNER_OK = 0,
    HWP_SIGNER_ERR_BAD_META,
    HWP_SIGNER_ERR_BAD_ACTION,
    HWP_SIGNER_ERR_BAD_STATE,
    HWP_SIGNER_ERR_SIGHASH_MISMATCH,
    HWP_SIGNER_ERR_NOT_VERIFIED,
    HWP_SIGNER_ERR_WRONG_SIGHASH,
    HWP_SIGNER_ERR_SIGN_FAILED,
} hwp_signer_error_t;

/**
 * ZIP-244 transaction metadata (125 bytes wire format).
 */
typedef struct {
    uint32_t version;
    uint32_t version_group_id;
    uint32_t consensus_branch_id;
    uint32_t lock_time;
    uint32_t expiry_height;
    uint8_t  orchard_flags;
    int64_t  value_balance;
    uint8_t  anchor[32];
    uint8_t  transparent_sig_digest[32];
    uint8_t  sapling_digest[32];
} hwp_tx_meta_t;

/**
 * Incremental ZIP-244 actions digest state.
 * Three parallel blake2b hashers for the three sub-digests.
 */
typedef struct {
    cx_blake2b_t compact_ctx;     // ZTxIdOrcActCHash
    cx_blake2b_t memos_ctx;       // ZTxIdOrcActMHash
    cx_blake2b_t noncompact_ctx;  // ZTxIdOrcActNHash
} hwp_actions_state_t;

/**
 * Full signer context.
 */
typedef struct {
    hwp_signer_state_t state;
    hwp_tx_meta_t tx_meta;
    hwp_actions_state_t actions_state;
    uint16_t actions_expected;
    uint16_t actions_received;
    uint8_t verified_sighash[32];
} hwp_signer_ctx_t;

/**
 * Initialize signer context.
 */
void hwp_signer_init(hwp_signer_ctx_t *ctx);

/**
 * Reset signer to IDLE state.
 */
void hwp_signer_reset(hwp_signer_ctx_t *ctx);

/**
 * Feed transaction metadata (125 bytes).
 * Transitions: IDLE -> RECEIVING_ACTIONS
 */
hwp_signer_error_t hwp_signer_feed_meta(hwp_signer_ctx_t *ctx,
                                         const uint8_t *meta_data,
                                         size_t meta_len,
                                         uint16_t total_actions);

/**
 * Feed one action's data (820 bytes).
 * Must be called exactly actions_expected times.
 * Transitions: stays in RECEIVING_ACTIONS
 */
hwp_signer_error_t hwp_signer_feed_action(hwp_signer_ctx_t *ctx,
                                           const uint8_t *action_data,
                                           size_t action_len);

/**
 * Verify the sighash computed on-device matches the expected sighash.
 * Transitions: RECEIVING_ACTIONS -> VERIFIED (on match)
 *              RECEIVING_ACTIONS -> IDLE (on mismatch)
 */
hwp_signer_error_t hwp_signer_verify(hwp_signer_ctx_t *ctx,
                                      const uint8_t *expected_sighash);
