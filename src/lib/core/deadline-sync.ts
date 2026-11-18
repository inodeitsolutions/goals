/**
 * Plans a one-way push of app deadlines to an external calendar: what to create, update or
 * remove, given what was pushed before. Pure; the version string detects changed events.
 */
export interface Desired {
	key: string;
	version: string;
}

export interface Known {
	key: string;
	externalId: string;
	version: string | null;
}

export interface DeadlinePlan<D extends Desired> {
	create: D[];
	update: { item: D; externalId: string }[];
	remove: Known[];
}

export function planDeadlineSync<D extends Desired>(desired: D[], known: Known[]): DeadlinePlan<D> {
	const byKey = new Map(known.map((k) => [k.key, k]));
	const wanted = new Set(desired.map((d) => d.key));
	const plan: DeadlinePlan<D> = { create: [], update: [], remove: [] };
	for (const d of desired) {
		const k = byKey.get(d.key);
		if (!k) plan.create.push(d);
		else if (k.version !== d.version) plan.update.push({ item: d, externalId: k.externalId });
	}
	plan.remove = known.filter((k) => !wanted.has(k.key));
	return plan;
}
