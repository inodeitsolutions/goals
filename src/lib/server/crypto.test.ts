import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './crypto';

const key = randomBytes(32).toString('base64');

describe('crypto', () => {
	it('round-trips, including unicode', () => {
		const s = 'tok-ćšđ-123';
		expect(decryptSecret(encryptSecret(s, key), key)).toBe(s);
	});
	it('uses a fresh IV, so equal inputs encrypt differently', () => {
		expect(encryptSecret('a', key)).not.toBe(encryptSecret('a', key));
	});
	it('never contains the plaintext', () => {
		expect(encryptSecret('super-secret-token', key)).not.toContain('super-secret');
	});
	it('rejects tampering and the wrong key', () => {
		const enc = encryptSecret('x', key);
		const parts = enc.split(':');
		parts[3] = Buffer.from('tampered').toString('base64url');
		expect(() => decryptSecret(parts.join(':'), key)).toThrow();
		expect(() => decryptSecret(enc, randomBytes(32).toString('base64'))).toThrow();
	});
	it('rejects missing/short keys and unknown formats', () => {
		expect(() => encryptSecret('x', '')).toThrow(/ENCRYPTION_KEY/);
		expect(() => encryptSecret('x', Buffer.from('short').toString('base64'))).toThrow(/32 bytes/);
		expect(() => decryptSecret('v9:a:b:c', key)).toThrow(/format/);
	});
});
