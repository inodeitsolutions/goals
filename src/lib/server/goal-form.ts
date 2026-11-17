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
	inactivityDays: z.coerce.number().int().min(1).max(365).default(7)
});

export const newGoalSchema = goalFields.extend({ type: z.enum(['metric', 'project', 'area']) });
