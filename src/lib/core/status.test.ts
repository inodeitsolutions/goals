import { describe, expect, it } from 'vitest';
import { cardStatus, isMetricBehind, phaseStatus } from './status';

const now = new Date('2026-03-10T10:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe('cardStatus', () => {
	const base = { now, inactivityDays: 7, behind: false, hasData: true };
	it('no_data when nothing exists', () => {
		expect(cardStatus({ ...base, hasData: false, lastActivity: null })).toBe('no_data');
	});
	it('behind beats inactive', () => {
		expect(cardStatus({ ...base, behind: true, lastActivity: daysAgo(30) })).toBe('behind');
	});
	it('inactive after the threshold', () => {
		expect(cardStatus({ ...base, lastActivity: daysAgo(8) })).toBe('inactive');
		expect(cardStatus({ ...base, lastActivity: daysAgo(7) })).toBe('on_track');
	});
	it('data without any activity timestamp is inactive', () => {
		expect(cardStatus({ ...base, lastActivity: null })).toBe('inactive');
	});
});

describe('isMetricBehind', () => {
	const deadline = new Date('2026-04-01T00:00:00Z');
	it('false without a deadline or when reached', () => {
		expect(isMetricBehind({ now, targetDate: null, reached: false, trend: null })).toBe(false);
		expect(isMetricBehind({ now, targetDate: deadline, reached: true, trend: null })).toBe(false);
	});
	it('true after the deadline', () => {
		expect(
			isMetricBehind({ now, targetDate: daysAgo(1), reached: false, trend: null })
		).toBe(true);
	});
	it('true when moving away or ETA after deadline', () => {
		expect(
			isMetricBehind({
				now,
				targetDate: deadline,
				reached: false,
				trend: { towardTarget: false, eta: null }
			})
		).toBe(true);
		expect(
			isMetricBehind({
				now,
				targetDate: deadline,
				reached: false,
				trend: { towardTarget: true, eta: new Date('2026-05-01T00:00:00Z') }
			})
		).toBe(true);
	});
	it('false when ETA is before the deadline or there is no trend yet', () => {
		expect(
			isMetricBehind({
				now,
				targetDate: deadline,
				reached: false,
				trend: { towardTarget: true, eta: new Date('2026-03-20T00:00:00Z') }
			})
		).toBe(false);
		expect(isMetricBehind({ now, targetDate: deadline, reached: false, trend: null })).toBe(false);
	});
});

describe('phaseStatus', () => {
	const phase = {
		startDate: new Date('2026-03-01T00:00:00Z'),
		dueDate: new Date('2026-03-21T00:00:00Z'),
		completedAt: null,
		progress: null
	};
	it('done wins', () => {
		expect(phaseStatus({ ...phase, completedAt: now }, new Date('2026-06-01Z'))).toBe('done');
	});
	it('late once the due day is over', () => {
		expect(phaseStatus(phase, new Date('2026-03-22T00:00:01Z'))).toBe('late');
		expect(phaseStatus(phase, new Date('2026-03-21T12:00:00Z'))).toBe('on_track');
	});
	it('upcoming before start or without start date', () => {
		expect(phaseStatus(phase, new Date('2026-02-20Z'))).toBe('upcoming');
		expect(phaseStatus({ ...phase, startDate: null }, now)).toBe('upcoming');
	});
	it('at_risk when progress trails the schedule by more than 15pp', () => {
		// halfway through the window (Mar 11), only 20% done
		expect(phaseStatus({ ...phase, progress: 0.2 }, new Date('2026-03-11T00:00:00Z'))).toBe(
			'at_risk'
		);
		expect(phaseStatus({ ...phase, progress: 0.4 }, new Date('2026-03-11T00:00:00Z'))).toBe(
			'on_track'
		);
	});
});
