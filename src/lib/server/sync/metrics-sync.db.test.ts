import { beforeAll, describe, expect, it, vi } from 'vitest';

// A metrics-only pull provider; tests read the requested ranges from `remote.ranges`.
const remote = vi.hoisted(() => ({
	ranges: [] as { from: Date; to: Date }[],
	value: 90,
	version: '1'
}));

vi.mock('../integrations/registry', async () => {
	const { z } = await import('zod');
	const mod = {
		manifest: {
			id: 'pull',
			name: 'Pull',
			get version() {
				return remote.version;
			},
			capabilities: ['metrics'],
			auth: { type: 'none' },
			configSchema: z.object({}),
			ruleTypes: []
		},
		createProvider: () => ({
			metrics: {
				fetchEntries: async (range: { from: Date; to: Date }) => {
					remote.ranges.push(range);
					const at = new Date('2026-11-02T06:00:00Z');
					return [
						{ catalogKey: 'body.weight', measuredAt: at, value: remote.value, externalId: 'w1' }
					];
				}
			}
		})
	};
	return { getModule: (id: string) => (id === 'pull' ? mod : undefined), listModules: () => [mod] };
});

const { createUser } = await import('../repos/users');
const { createIntegration, getIntegration } = await import('../repos/integrations');
const { listEntries, listMetrics } = await import('../repos/metrics');
const { syncIntegration } = await import('./runner');

let A: { userId: string };
let id: string;

beforeAll(async () => {
	A = {
		userId: (await createUser({ email: `ms-${Date.now()}@t.dev`, password: 'passw0rd-A!' })).id
	};
	id = await createIntegration(A, {
		providerId: 'pull',
		label: 'p',
		authType: 'none',
		syncIntervalMin: 120
	});
});

describe('metric pulls in the sync runner', () => {
	it('backfills a year first, then re-reads from the last sync with overlap, idempotently', async () => {
		expect(await syncIntegration(A, id)).toBe('ok');
		const [first] = remote.ranges;
		const days = (first.to.getTime() - first.from.getTime()) / 86_400_000;
		expect(Math.round(days)).toBe(365);

		remote.value = 89.5; // the source corrected the value
		expect(await syncIntegration(A, id)).toBe('ok');
		const lastSync = (await getIntegration(A, id))!.lastSyncAt!;
		const second = remote.ranges[1];
		expect(second.from.getTime()).toBeLessThan(lastSync.getTime());
		expect((second.to.getTime() - second.from.getTime()) / 86_400_000).toBeLessThan(4);

		const metric = (await listMetrics(A)).find((m) => m.catalogKey === 'body.weight')!;
		const entries = await listEntries(A, metric.id);
		expect(entries).toHaveLength(1);
		expect(Number(entries[0].value)).toBe(89.5);
		expect((await getIntegration(A, id))!.nextSyncAt).not.toBeNull();
	});

	it('re-reads a year once after the module version changes', async () => {
		remote.version = '2';
		expect(await syncIntegration(A, id)).toBe('ok');
		expect(await syncIntegration(A, id)).toBe('ok');
		const [again, after] = remote.ranges.slice(-2);
		const days = (r: { from: Date; to: Date }) => (r.to.getTime() - r.from.getTime()) / 86_400_000;
		expect(Math.round(days(again))).toBe(365);
		expect(days(after)).toBeLessThan(4);
	});
});
