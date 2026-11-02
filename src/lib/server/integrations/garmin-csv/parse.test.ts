import { describe, expect, it } from 'vitest';
import { parseGarminCsv, UnrecognizedFormatError } from './parse';

// Synthetic data in the exact layout of Garmin Connect exports (not real measurements).
const BOM = '﻿';
const TZ = 'Europe/Belgrade';

const WEIGHT = `${BOM}Time,Weight,Change,BMI,Body Fat,Skeletal Muscle Mass,Bone Mass,Body Water,
" Nov 2, 2026",
8:50 AM,100.4 kg,1.5 kg,30.3,25.4 %,40.6 kg,3.2 kg,50.4 %,
" Oct 28, 2026",
7:17 AM,99.9 kg,1.6 kg,30.1,25 %,40.3 kg,3.2 kg,50.7 %,
9:30 PM,100.2 kg,0.3 kg,30.2,--,--,--,--,
`;

const BP = `${BOM}Week,Systolic Range,Diastolic Range,Readings,
"Oct 27, 2026 - Nov 2, 2026",130 - 130,90 - 90,1,
"Oct 20, 2026 - Oct 26, 2026",132 - 146,100 - 103,3,
`;

describe('parseGarminCsv: weight', () => {
	const r = parseGarminCsv(WEIGHT, TZ);
	const at = (key: string, iso: string) =>
		r.entries.find((e) => e.catalogKey === key && e.measuredAt.toISOString() === iso)?.value;

	it('reads local time in the user zone and converts to UTC', () => {
		// 8:50 AM CET (UTC+1 on Nov 2) = 07:50Z
		expect(at('body.weight', '2026-11-02T07:50:00.000Z')).toBe(100.4);
		// 9:30 PM CEST/CET on Oct 28: still CET after Oct 25 -> 20:30Z
		expect(at('body.weight', '2026-10-28T20:30:00.000Z')).toBe(100.2);
	});
	it('maps body composition columns to catalog keys', () => {
		const iso = '2026-11-02T07:50:00.000Z';
		expect(at('body.bmi', iso)).toBe(30.3);
		expect(at('body.fat_pct', iso)).toBe(25.4);
		expect(at('body.muscle_kg', iso)).toBe(40.6);
		expect(at('body.bone_kg', iso)).toBe(3.2);
		expect(at('body.water_pct', iso)).toBe(50.4);
	});
	it('skips "--" cells and the Change column, keeps several readings per day', () => {
		expect(
			r.entries.filter((e) => e.measuredAt.toISOString() === '2026-10-28T20:30:00.000Z')
		).toHaveLength(2);
		expect(r.entries.some((e) => e.catalogKey.includes('change'))).toBe(false);
		expect(r.entries).toHaveLength(6 + 6 + 2);
	});
	it('has stable external ids', () => {
		const ids = r.entries.map((e) => e.externalId);
		expect(new Set(ids).size).toBe(ids.length);
	});
	it('converts pounds to kilograms', () => {
		const lb = `Time,Weight\n" Nov 2, 2026",\n8:00 AM,220.0 lb,\n`;
		expect(parseGarminCsv(lb, TZ).entries[0].value).toBeCloseTo(99.79, 2);
	});
});

describe('parseGarminCsv: blood pressure', () => {
	const r = parseGarminCsv(BP, TZ);
	it('imports single readings exactly and ranges as midpoint with a note + warning', () => {
		const exact = r.entries.filter(
			(e) => e.measuredAt.toISOString() === '2026-11-02T11:00:00.000Z'
		);
		expect(exact.map((e) => [e.catalogKey, e.value, e.note])).toEqual([
			['bp.systolic', 130, undefined],
			['bp.diastolic', 90, undefined]
		]);
		const ranged = r.entries.filter(
			(e) => e.measuredAt.toISOString() === '2026-10-26T11:00:00.000Z'
		);
		expect(ranged.map((e) => e.value)).toEqual([139, 102]); // 132..146, 100..103 (101.5 rounds up)
		expect(ranged[0].note).toContain('3 readings');
		expect(r.warnings).toEqual(['bp_weekly_range:1']);
	});
});

describe('parseGarminCsv: weekly and monthly series', () => {
	it('resting heart rate, MM/DD/YYYY', () => {
		const r = parseGarminCsv(`${BOM},Resting Heart Rate\n11/04/2025,59\n11/25/2025,63\n`, TZ);
		expect(r.entries.map((e) => [e.catalogKey, e.value, e.measuredAt.toISOString()])).toEqual([
			['heart.resting_hr', 59, '2025-11-04T11:00:00.000Z'],
			['heart.resting_hr', 63, '2025-11-25T11:00:00.000Z']
		]);
	});
	it('resting heart rate, DD/MM/YYYY is detected', () => {
		const r = parseGarminCsv(`,Resting Heart Rate\n25/11/2025,63\n`, TZ);
		expect(r.entries[0].measuredAt.toISOString()).toBe('2025-11-25T11:00:00.000Z');
	});
	it('VO2 max, two header lines and a middle column', () => {
		const r = parseGarminCsv(
			`${BOM}VO₂ Max,\n,VO₂ Max\nDec 2025,VO₂ Max,33.6\nJan 2026,VO₂ Max,33.3`,
			TZ
		);
		expect(r.entries.map((e) => [e.catalogKey, e.value])).toEqual([
			['activity.vo2max', 33.6],
			['activity.vo2max', 33.3]
		]);
		expect(r.skippedRows).toBe(0);
	});
	it('endurance score', () => {
		const r = parseGarminCsv(`${BOM},Endurance Score\nDec 2025,3511\nJan 2026,3501`, TZ);
		expect(r.entries.map((e) => e.value)).toEqual([3511, 3501]);
		expect(r.entries[0].catalogKey).toBe('activity.endurance_score');
	});
});

describe('parseGarminCsv: errors', () => {
	it('rejects unknown layouts', () => {
		expect(() => parseGarminCsv('a,b\n1,2\n', TZ)).toThrow(UnrecognizedFormatError);
	});
	it('counts unparseable data rows instead of failing', () => {
		const r = parseGarminCsv(`,Resting Heart Rate\n11/04/2025,59\nnot a date,60\n`, TZ);
		expect(r.entries).toHaveLength(1);
		expect(r.skippedRows).toBe(1);
	});
});
