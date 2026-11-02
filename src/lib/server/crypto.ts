import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { config } from './config';

/**
 * AES-256-GCM for integration credentials. Stored as `v1:<iv>:<tag>:<ciphertext>` (base64url).
 * The `v1` prefix is the key version, so a future key rotation can decrypt old values.
 */
const VERSION = 'v1';

function keyFrom(base64: string | undefined): Buffer {
	if (!base64) throw new Error('ENCRYPTION_KEY is not set');
	const key = Buffer.from(base64, 'base64');
	if (key.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes, base64 encoded');
	return key;
}

export function encryptSecret(plain: string, base64Key = config().ENCRYPTION_KEY): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', keyFrom(base64Key), iv);
	const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
	return [VERSION, iv, cipher.getAuthTag(), ct]
		.map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
		.join(':');
}

export function decryptSecret(stored: string, base64Key = config().ENCRYPTION_KEY): string {
	const [version, iv, tag, ct] = stored.split(':');
	if (version !== VERSION || !iv || !tag || !ct) throw new Error('unsupported secret format');
	const decipher = createDecipheriv(
		'aes-256-gcm',
		keyFrom(base64Key),
		Buffer.from(iv, 'base64url')
	);
	decipher.setAuthTag(Buffer.from(tag, 'base64url'));
	return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString(
		'utf8'
	);
}

export const encryptJson = (value: unknown) => encryptSecret(JSON.stringify(value));
export const decryptJson = <T>(stored: string): T => JSON.parse(decryptSecret(stored)) as T;
