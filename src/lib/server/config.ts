import { z } from 'zod';

const bool = z
	.enum(['true', 'false', '1', '0'])
	.default('false')
	.transform((v) => v === 'true' || v === '1');

const schema = z.object({
	DATABASE_URL: z.string().min(1),
	ENCRYPTION_KEY: z.string().optional(),
	REGISTRATION_ENABLED: bool,
	ENABLE_EXAMPLE_INTEGRATION: bool,
	RUN_MIGRATIONS: bool,
	SYNC_ENABLED: z
		.enum(['true', 'false', '1', '0'])
		.default('true')
		.transform((v) => v === 'true' || v === '1'),
	LOG_LEVEL: z.string().default('info')
});

export type Config = z.infer<typeof schema>;

let cached: Config | undefined;

/** Parsed lazily so importing modules never fails at build time. */
export function config(): Config {
	cached ??= schema.parse(process.env);
	return cached;
}
