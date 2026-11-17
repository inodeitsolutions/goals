import { z } from 'zod';

// Shared by "new goal" and "edit goal". Empty inputs mean "not set".
const day = z.preprocess((v) => (v === '' || v == null ? null : v), z.iso.date().nullable());
const text = (max?: number) =>
	z.preprocess(
		(v) => (v == null || String(v).trim() === '' ? null : String(v).trim()),
		max ? z.string().max(max).nullable() : z.string().nullable()
	);

export const goalFields = z.object({
	title: z.string().trim().min(1).max(255),
	description: text(),
	why: text(),
	area: text(64),
	startDate: day,
	targetDate: day,
	inactivityDays: z.coerce.number().int().min(1).max(365).default(7),
	weeklyTarget: z.preprocess(
		(v) => (v === '' || v == null ? null : v),
		z.coerce.number().int().min(1).max(7).nullable()
	)
});

/** Habit goals need a weekly quota; other types never keep one. */
export const withTarget = <T extends { weeklyTarget: number | null }>(type: string, v: T) =>
	type === 'habit' ? (v.weeklyTarget === null ? null : v) : { ...v, weeklyTarget: null };

export const newGoalSchema = goalFields.extend({
	type: z.enum(['metric', 'project', 'area', 'habit'])
});
