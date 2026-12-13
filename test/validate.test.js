'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isSolanaAddress } = require('../src/validate');
const { resolveMode } = require('../src/coingecko');

test('accepts public Solana mints (BONK, wrapped SOL)', () => {
  assert.equal(isSolanaAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'), true);
  assert.equal(isSolanaAddress('So11111111111111111111111111111111111111112'), true);
});

test('rejects EVM addresses, junk and empty input', () => {
  assert.equal(isSolanaAddress('0x742d35Cc6634C0532925a3b844Bc454e4438f44e'), false);
  assert.equal(isSolanaAddress('not an address'), false);
  assert.equal(isSolanaAddress(''), false);
  assert.equal(isSolanaAddress(null), false);
  assert.equal(isSolanaAddress('1111111111111111111111111111111'), false); // 31 chars
});

test('CoinGecko mode resolution defaults to keyless', () => {
  assert.equal(resolveMode({}), 'keyless');
  assert.equal(resolveMode({ COINGECKO_MODE: 'demo' }), 'demo');
  assert.equal(resolveMode({ COINGECKO_MODE: 'pro' }), 'pro');
  assert.equal(resolveMode({ COINGECKO_MODE: 'analyst' }), 'pro');
  assert.equal(resolveMode({ COINGECKO_MODE: 'bogus' }), 'keyless');
});
