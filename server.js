// Production entry. adapter-node 6 no longer reads ORIGIN: it derives the origin from request
// headers and assumes https when no protocol header is configured. That breaks SvelteKit's CSRF
// check behind a proxy that does not forward the original scheme/host. Here the public origin
// comes from the ORIGIN env var instead, and the proxy headers are never trusted for it.
process.env.PROTOCOL_HEADER ??= 'x-forwarded-proto';
process.env.HOST_HEADER ??= 'x-forwarded-host';

const { server } = await import('./build/index.js');

if (process.env.ORIGIN) {
	const origin = new URL(process.env.ORIGIN);
	server.prependListener('request', (req) => {
		req.headers['x-forwarded-proto'] = origin.protocol.slice(0, -1);
		req.headers['x-forwarded-host'] = origin.host;
	});
} else {
	console.warn('ORIGIN is not set: the origin is taken from proxy headers (https is assumed).');
}
