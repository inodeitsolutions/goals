import { describe, expect, it } from 'vitest';
import { parseEstimate, parseHabitCheck, parseReschedule } from './task-form';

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

describe('parseHabitCheck', () => {
	const today = '2026-11-17';

	it('reads a check and an uncheck', () => {
		expect(parseHabitCheck(form({ goalId: 'g', day: today, done: '1' }), today)).toEqual({
			goalId: 'g',
			day: today,
			done: true
		});
		expect(parseHabitCheck(form({ goalId: 'g', day: '2026-11-03', done: '0' }), today)).toEqual({
			goalId: 'g',
			day: '2026-11-03',
			done: false
		});
	});

	it('refuses future, too old and malformed days', () => {
		expect(parseHabitCheck(form({ goalId: 'g', day: '2026-11-18', done: '1' }), today)).toBeNull();
		expect(parseHabitCheck(form({ goalId: 'g', day: '2026-11-02', done: '1' }), today)).toBeNull();
		expect(parseHabitCheck(form({ goalId: 'g', day: 'today', done: '1' }), today)).toBeNull();
		expect(parseHabitCheck(form({ day: today, done: '1' }), today)).toBeNull();
	});
});

describe('parseEstimate', () => {
	it('reads a quick value, a custom value and a clear', () => {
		expect(parseEstimate(form({ id: 't', minutes: '30' }))).toEqual({ id: 't', minutes: 30 });
		expect(parseEstimate(form({ id: 't', minutes: '__pick', custom: '75' }))).toEqual({
			id: 't',
			minutes: 75
		});
		expect(parseEstimate(form({ id: 't', minutes: '' }))).toEqual({ id: 't', minutes: null });
	});

	it('rejects malformed and out-of-range values', () => {
		expect(parseEstimate(form({ minutes: '30' }))).toBeNull();
		expect(parseEstimate(form({ id: 't', minutes: '0' }))).toBeNull();
		expect(parseEstimate(form({ id: 't', minutes: '1.5' }))).toBeNull();
		expect(parseEstimate(form({ id: 't', minutes: '1441' }))).toBeNull();
		expect(parseEstimate(form({ id: 't', minutes: '__pick', custom: '' }))).toBeNull();
	});
});
