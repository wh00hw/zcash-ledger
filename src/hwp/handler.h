#pragma once

#include "../types.h"

/**
 * HWP v2 APDU handler.
 *
 * Called from the APDU dispatcher for INS=0x40.
 * Handles APDU chunk reassembly and HWP message dispatch.
 *
 * APDU chunking protocol (from zcash-hw-wallet-sdk LedgerTransport):
 *   P1=0x80: continuation chunk (more data follows)
 *   P1=0x00: final chunk (complete HWP frame ready)
 *   P2=0x00: always
 *
 * @return 0 if success, negative integer otherwise.
 */
int hwp_handle_apdu(const command_t *cmd);
