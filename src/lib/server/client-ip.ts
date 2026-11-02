/**
 * Client address for rate limiting. Behind a proxy adapter-node throws if the configured
 * ADDRESS_HEADER is missing from a request; a limiter must never turn that into a 500.
 */
export function clientIp(event: { getClientAddress: () => string }): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}
