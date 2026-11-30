import { count, eq } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/mysql-core';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../db';
import * as schema from '../db/schema';
import { saveReviewStep } from '../services/review';
import { saveQuarterStep } from '../services/quarter-review';
import { quarterOf } from '../../core/quarter';
import { deleteAccount, EXPORT_TABLES, exportUserData } from './account';
import { createCounter } from './counters';
import { addNote, addPhase, createGoal } from './goals';
import { setCheckin } from './habits';
import { createIntegration, recordSyncRun } from './integrations';
import { addEntry, createCustomMetric, ensureCatalogMetric, linkMetricToGoal } from './metrics';
import {
	addRule,
	listIntegrationTasks,
	replaceLinks,
	upsertContainers,
	upsertTasks
} from './tasks';
import { createUser } from './users';

let A: { userId: string };
let B: { userId: string };
const SECRET = 'v1:topsecretiv:topsecrettag:topsecretciphertext';

async function seed(ctx: { userId: string }, tag: string) {
	const goal = await createGoal(ctx, { type: 'metric', title: `${tag} goal` });
	await addPhase(ctx, goal.id, { title: 'p', dueDate: '2026-12-01' });
	await addNote(ctx, goal.id, `${tag} note`);
	const habit = await createGoal(ctx, { type: 'habit', title: `${tag} habit`, weeklyTarget: 3 });
	await setCheckin(ctx, habit.id, '2026-11-02', true);
	await createCounter(ctx, { title: `${tag} counter`, startDate: '2026-11-01' });
	const metric = await createCustomMetric(ctx, { name: `${tag} metric`, unit: 'kg' });
	await addEntry(ctx, { metricId: metric.id, value: 90 });
	await linkMetricToGoal(ctx, {
		goalId: goal.id,
		metricId: metric.id,
		startValue: 95,
		targetValue: 85,
		direction: 'down'
	});
	const integ = await createIntegration(ctx, {
		providerId: 'stub',
		label: tag,
		authType: 'api_token',
		credentialsEnc: SECRET
	});
	await upsertTasks(ctx, integ, [
		{
			externalId: 't1',
			title: `${tag} task`,
			status: 'open',
			dueDate: null,
			priority: 1,
			completedAt: null,
			containerIds: [],
			tags: [],
			url: null
		}
	]);
	await ensureCatalogMetric(ctx, 'bp.systolic', { metric: 'Systolic', group: 'Blood pressure' }); // creates a metric group
	const [task] = await listIntegrationTasks(ctx, integ);
	await replaceLinks(ctx, integ, [
		{ goalId: goal.id, phaseId: null, taskId: task.id, viaRuleId: 'r' }
	]);
	await upsertContainers(ctx, integ, [{ externalId: 'l1', kind: 'label', name: 'l' }]);
	await addRule(ctx, {
		goalId: goal.id,
		integrationId: integ,
		ruleType: 'label',
		params: { label: 'x' }
	});
	await recordSyncRun(ctx, integ, { startedAt: new Date(), ok: true, stats: { n: 1 } });
	await saveReviewStep(
		ctx,
		{
			weekStart: '2026-10-26',
			timezone: 'UTC',
			userWeekStart: 1,
			today: '2026-11-02',
			now: new Date('2026-11-02T10:00:00Z')
		},
		{ goalId: goal.id, focus: `${tag} focus`, values: {} }
	);
	await saveQuarterStep(
		ctx,
		{ quarter: quarterOf('2026-07-01'), timezone: 'UTC', weekStart: 1 },
		{ goalId: goal.id, intention: `${tag} intention` }
	);
}

beforeAll(async () => {
	const s = Date.now();
	A = { userId: (await createUser({ email: `xa-${s}@t.dev`, password: 'passw0rd-A!' })).id };
	B = { userId: (await createUser({ email: `xb-${s}@t.dev`, password: 'passw0rd-B!' })).id };
	await seed(A, 'alpha');
	await seed(B, 'beta');
});

describe('data export', () => {
	it('covers every table with user data (so new tables cannot be forgotten)', () => {
		const exported = new Set(Object.values(EXPORT_TABLES).map((t) => getTableConfig(t).name));
		const owning = Object.values(schema)
			.filter(
				(v): v is (typeof schema)['goals'] =>
					typeof v === 'object' && v !== null && 'getSQL' in (v as object)
			)
			.map((t) => getTableConfig(t))
			.filter((c) => c.columns.some((col) => col.name === 'user_id'))
			.map((c) => c.name)
			.filter((n) => n !== 'sessions'); // sessions are credentials, not user data
		expect(owning.length).toBeGreaterThan(15);
		expect(owning.filter((n) => !exported.has(n))).toEqual([]);
	});

	it("contains only the caller's data, and never secrets", async () => {
		const out = await exportUserData(A);
		const json = JSON.stringify(out);
		expect(json).toContain('alpha goal');
		expect(json).toContain('alpha focus');
		expect(json).not.toContain('beta');
		expect(json).not.toContain('passwordHash');
		expect(json).not.toContain('password_hash');
		expect(json).not.toContain('topsecret'); // integration credentials
		expect(out.user.email).toContain('xa-');
		for (const [name, rows] of Object.entries(out.data))
			expect(rows.length, name).toBeGreaterThan(0);
	});
});

describe('account deletion', () => {
	it("removes everything the user owned and nothing of anybody else's", async () => {
		await deleteAccount(A);

		for (const [name, table] of Object.entries(EXPORT_TABLES)) {
			const [{ n }] = await db.select({ n: count() }).from(table).where(eq(table.userId, A.userId));
			expect(n, `${name} rows left after deletion`).toBe(0);
		}
		const [{ n: sessions }] = await db
			.select({ n: count() })
			.from(schema.sessions)
			.where(eq(schema.sessions.userId, A.userId));
		expect(sessions).toBe(0);
		const [{ n: usersLeft }] = await db
			.select({ n: count() })
			.from(schema.users)
			.where(eq(schema.users.id, A.userId));
		expect(usersLeft).toBe(0);

		const b = await exportUserData(B);
		expect(JSON.stringify(b)).toContain('beta goal');
		for (const [name, rows] of Object.entries(b.data))
			expect(rows.length, `B ${name}`).toBeGreaterThan(0);
	});
});
