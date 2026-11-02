import { describe, expect, it } from 'vitest';
import { buildTimeline, type TimelinePhaseInput } from './timeline';

const phase = (
	id: string,
	due: string,
	over: Partial<TimelinePhaseInput> = {}
): TimelinePhaseInput => ({
	id,
	title: id,
	startDate: null,
	dueDate: due,
	done: false,
	status: 'on_track',
	...over
});

describe('buildTimeline', () => {
	it('returns null without phases', () => {
		expect(
			buildTimeline([], { goalStart: null, goalDeadline: null, today: '2026-11-02' })
		).toBeNull();
	});

	it('chains phases without a start onto the previous deadline', () => {
		const t = buildTimeline(
			[phase('b', '2026-12-31'), phase('a', '2026-12-01', { startDate: '2026-11-01' })],
			{ goalStart: null, goalDeadline: null, today: '2026-11-15' }
		)!;
		expect(t.bars.map((b) => [b.id, b.start, b.end])).toEqual([
			['a', '2026-11-01', '2026-12-01'],
			['b', '2026-12-01', '2026-12-31']
		]);
		expect(t.from).toBe('2026-11-01');
		expect(t.to).toBe('2026-12-31');
		// 60-day axis: Dec 1 is day 30 -> 50%
		expect(t.bars[1].leftPct).toBeCloseTo(50, 0);
		expect(t.bars[1].widthPct).toBeCloseTo(50, 0);
	});

	it('first phase without a start uses goal start, else a two-week default', () => {
		const withStart = buildTimeline([phase('a', '2026-12-01')], {
			goalStart: '2026-11-10',
			goalDeadline: null,
			today: '2026-11-15'
		})!;
		expect(withStart.bars[0].start).toBe('2026-11-10');
		const none = buildTimeline([phase('a', '2026-12-01')], {
			goalStart: null,
			goalDeadline: null,
			today: '2026-11-25'
		})!;
		expect(none.bars[0].start).toBe('2026-11-17');
	});

	it('never lets a start fall after its deadline', () => {
		const t = buildTimeline([phase('a', '2026-11-01', { startDate: '2026-12-01' })], {
			goalStart: null,
			goalDeadline: null,
			today: '2026-11-01'
		})!;
		expect(t.bars[0].start).toBe('2026-11-01');
	});

	it('places today and the goal deadline on the axis, extending it for a later deadline', () => {
		const t = buildTimeline([phase('a', '2026-11-30', { startDate: '2026-11-01' })], {
			goalStart: null,
			goalDeadline: '2026-12-30',
			today: '2026-11-16'
		})!;
		expect(t.to).toBe('2026-12-30');
		expect(t.todayPct).toBeCloseTo((15 / 59) * 100, 1);
		expect(t.deadlinePct).toBe(100);
	});

	it('hides today when it is far from the plan, and extends the axis when it is close', () => {
		const far = buildTimeline([phase('a', '2026-11-30', { startDate: '2026-11-01' })], {
			goalStart: null,
			goalDeadline: null,
			today: '2027-06-01'
		})!;
		expect(far.todayPct).toBeNull();
		const late = buildTimeline([phase('a', '2026-11-30', { startDate: '2026-11-01' })], {
			goalStart: null,
			goalDeadline: null,
			today: '2026-12-10'
		})!;
		expect(late.to).toBe('2026-12-10');
		expect(late.todayPct).toBe(100);
	});

	it('emits month ticks inside the range and keeps tiny bars visible', () => {
		const t = buildTimeline(
			[
				phase('a', '2026-12-15', { startDate: '2026-11-20' }),
				phase('b', '2026-12-15', { startDate: '2026-12-15' })
			],
			{
				goalStart: null,
				goalDeadline: null,
				today: '2026-11-25'
			}
		)!;
		expect(t.months.map((m) => m.date)).toEqual(['2026-12-01']);
		expect(t.bars[1].widthPct).toBeGreaterThanOrEqual(1.5);
	});
});
