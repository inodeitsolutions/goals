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
	LOG_LEVEL: z.string().default('info'),
	// Public URL (also read by server.js); used for links in calendar events.
	ORIGIN: z.string().optional(),
	// Google OAuth client for the calendar integration; without them it is not offered.
	GOOGLE_CLIENT_ID: z.string().optional(),
	GOOGLE_CLIENT_SECRET: z.string().optional(),
	// Weather forecast and place search (Open-Meteo, no key); override for fake-server tests.
	WEATHER_API_URL: z.string().default('https://api.open-meteo.com/v1/forecast'),
	GEOCODING_API_URL: z.string().default('https://geocoding-api.open-meteo.com/v1/search')
});

export type Config = z.infer<typeof schema>;

let cached: Config | undefined;

/** Parsed lazily so importing modules never fails at build time. */
export function config(): Config {
	cached ??= schema.parse(process.env);
	return cached;
}
