import { describe, expect, it } from 'vitest';
import { planDeadlineSync } from './deadline-sync';

describe('planDeadlineSync', () => {
	it('creates new, updates changed, keeps unchanged and removes gone deadlines', () => {
		const plan = planDeadlineSync(
			[
				{ key: 'new', version: 'a' },
				{ key: 'same', version: 'b' },
				{ key: 'moved', version: 'c2' }
			],
			[
				{ key: 'same', externalId: 'e1', version: 'b' },
				{ key: 'moved', externalId: 'e2', version: 'c1' },
				{ key: 'deleted', externalId: 'e3', version: 'd' }
			]
		);
		expect(plan.create.map((d) => d.key)).toEqual(['new']);
		expect(plan.update).toEqual([{ item: { key: 'moved', version: 'c2' }, externalId: 'e2' }]);
		expect(plan.remove.map((k) => k.externalId)).toEqual(['e3']);
	});
});
