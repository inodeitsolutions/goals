import { describe, expect, it } from 'vitest';
import { computeTrend } from './trend';

const now = new Date('2026-03-01T12:00:00Z');
const day = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe('computeTrend', () => {
	it('needs at least 3 points in the window', () => {
		const pts = [
			{ at: day(10), value: 90 },
			{ at: day(2), value: 89 }
		];
		expect(computeTrend(pts, 85, 'down', now)).toBeNull();
	});

	it('ignores points outside the window', () => {
		const pts = [
			{ at: day(60), value: 100 },
			{ at: day(10), value: 90 },
			{ at: day(5), value: 89 }
		];
		expect(computeTrend(pts, 85, 'down', now)).toBeNull();
	});

	it('projects an ETA for a steady loss', () => {
		// -0.1 kg/day, 90 kg now (day 0), target 85 -> ~50 days
		const pts = [20, 15, 10, 5, 0].map((d) => ({ at: day(d), value: 90 + d * 0.1 }));
		const t = computeTrend(pts, 85, 'down', now)!;
		expect(t.slopePerDay).toBeCloseTo(-0.1);
		expect(t.towardTarget).toBe(true);
		expect(t.fittedNow).toBeCloseTo(90);
		const days = (t.eta!.getTime() - now.getTime()) / 86_400_000;
		expect(days).toBeCloseTo(50, 0);
	});

	it('has no ETA when moving away from the target', () => {
		const pts = [20, 10, 0].map((d) => ({ at: day(d), value: 90 - d * 0.1 }));
		const t = computeTrend(pts, 85, 'down', now)!;
		expect(t.towardTarget).toBe(false);
		expect(t.eta).toBeNull();
	});

	it('reports ETA = now when the fitted value already passed the target', () => {
		const pts = [10, 5, 0].map((d) => ({ at: day(d), value: 84 + d * 0.1 }));
		const t = computeTrend(pts, 85, 'down', now)!;
		expect(t.eta!.getTime()).toBe(now.getTime());
	});

	it('works for upward goals', () => {
		const pts = [20, 10, 0].map((d) => ({ at: day(d), value: 60 + (20 - d) * 0.2 }));
		const t = computeTrend(pts, 70, 'up', now)!;
		expect(t.towardTarget).toBe(true);
		expect(t.eta!.getTime()).toBeGreaterThan(now.getTime());
	});

	it('returns null when all points share a timestamp', () => {
		const pts = [1, 2, 3].map((v) => ({ at: day(1), value: v }));
		expect(computeTrend(pts, 5, 'up', now)).toBeNull();
	});
});
