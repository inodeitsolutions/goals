import { describe, expect, it } from 'vitest';
import { parseReschedule } from './task-form';

const form = (o: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(o)) f.set(k, v);
	return f;
};

describe('parseReschedule', () => {
	it('reads a quick day, no date and a picked date', () => {
		expect(parseReschedule(form({ id: 't', dueDate: '2026-11-20' }))).toEqual({
			id: 't',
			dueDate: '2026-11-20'
		});
		expect(parseReschedule(form({ id: 't', dueDate: '' }))).toEqual({ id: 't', dueDate: null });
		expect(parseReschedule(form({ id: 't', dueDate: '__pick', pick: '2026-12-01' }))).toEqual({
			id: 't',
			dueDate: '2026-12-01'
		});
	});

	it('rejects malformed input', () => {
		expect(parseReschedule(form({ dueDate: '2026-11-20' }))).toBeNull();
		expect(parseReschedule(form({ id: 't', dueDate: 'tomorrow' }))).toBeNull();
		expect(parseReschedule(form({ id: 't', dueDate: '__pick', pick: '' }))).toBeNull();
	});
});
