#!/usr/bin/env node
/** Tripwire: /login auth helper (SHA-256 parity, credentials, redirect safety, persistence). */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
	AUTH_STORAGE_KEY,
	AUTH_HASH_HEX,
	sha256Hex,
	verifyCredentials,
	sanitizeNextPath,
	isAuthenticated,
	saveAuth,
	clearAuth,
} from '../src/lib/auth.mjs';
import { withBase } from '../src/lib/base.mjs';

const _nodeSha256 = (s) => createHash('sha256').update(s).digest('hex');

// SHA-256 parity against node:crypto (ASCII, empty, UTF-8, multi-block)
for (const sample of ['', 'ginger:wiki2027', 'Họ Gừng Zingiberaceae', 'a'.repeat(130)]) {
	assert.equal(sha256Hex(sample), _nodeSha256(sample), `sha256 mismatch for length ${sample.length}`);
}
assert.equal(AUTH_HASH_HEX, _nodeSha256('ginger:wiki2027'));

// Credential verification
assert.equal(verifyCredentials('ginger', 'wiki2027'), true);
assert.equal(verifyCredentials('  ginger  ', 'wiki2027'), true);
assert.equal(verifyCredentials('ginger', 'wrong'), false);
assert.equal(verifyCredentials('Ginger', 'wiki2027'), false);
assert.equal(verifyCredentials('', 'wiki2027'), false);
assert.equal(verifyCredentials('ginger', ''), false);

// Open-redirect protection
assert.equal(sanitizeNextPath('/explorer?q=curcuma'), '/explorer?q=curcuma');
assert.equal(sanitizeNextPath('/species/zingiber-officinale#top'), '/species/zingiber-officinale#top');
assert.equal(sanitizeNextPath('https://evil.example/'), '/');
assert.equal(sanitizeNextPath('//evil.example/'), '/');
assert.equal(sanitizeNextPath('/login?next=/'), '/');
assert.equal(sanitizeNextPath(''), '/');
assert.equal(sanitizeNextPath(null), '/');

// Subpath (GitHub Pages BASE_PATH=/ginger-wiki)
assert.equal(sanitizeNextPath('/ginger-wiki/explorer?q=curcuma', '/ginger-wiki'), '/ginger-wiki/explorer?q=curcuma');
assert.equal(sanitizeNextPath('/ginger-wiki/login', '/ginger-wiki'), '/ginger-wiki/');
assert.equal(sanitizeNextPath('/other-repo/', '/ginger-wiki'), '/ginger-wiki/');
assert.equal(sanitizeNextPath('', '/ginger-wiki'), '/ginger-wiki/');
assert.equal(withBase('/', '/ginger-wiki'), '/ginger-wiki/');
assert.equal(withBase('/login', '/ginger-wiki'), '/ginger-wiki/login');
assert.equal(withBase('/ginger-wiki/login', '/ginger-wiki'), '/ginger-wiki/login');
assert.equal(withBase('https://example.com/a.jpg', '/ginger-wiki'), 'https://example.com/a.jpg');
assert.equal(withBase('/explorer', ''), '/explorer');

// Storage persistence & logout
const _memStore = () => {
	const map = new Map();
	return {
		getItem: (k) => (map.has(k) ? map.get(k) : null),
		setItem: (k, v) => map.set(k, String(v)),
		removeItem: (k) => map.delete(k),
	};
};

const local = _memStore();
const session = _memStore();
assert.equal(isAuthenticated(local, session), false);

saveAuth(true, local, session);
assert.equal(local.getItem(AUTH_STORAGE_KEY), AUTH_HASH_HEX);
assert.equal(session.getItem(AUTH_STORAGE_KEY), null);
assert.equal(isAuthenticated(local, session), true);

saveAuth(false, local, session);
assert.equal(local.getItem(AUTH_STORAGE_KEY), null);
assert.equal(session.getItem(AUTH_STORAGE_KEY), AUTH_HASH_HEX);
assert.equal(isAuthenticated(local, session), true);

clearAuth(local, session);
assert.equal(isAuthenticated(local, session), false);

local.setItem(AUTH_STORAGE_KEY, 'forged-value');
assert.equal(isAuthenticated(local, session), false);

console.log('auth.test: ok');
