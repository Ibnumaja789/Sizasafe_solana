'use strict';
// Solana addresses are base58-encoded 32-byte public keys (32-44 chars).
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function isSolanaAddress(value) {
  return typeof value === 'string' && BASE58_RE.test(value.trim());
}
module.exports = { isSolanaAddress, BASE58_RE };
