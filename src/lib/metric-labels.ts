import * as messages from '#lib/paraglide/messages.js';
import { catalogMessageKey } from './core/metric-catalog';

const lookup = messages as unknown as Record<string, (() => string) | undefined>;

/** Localized name for catalog metrics, the stored name for custom ones. */
export function metricName(metric: { name: string; catalogKey: string | null }): string {
	if (!metric.catalogKey) return metric.name;
	return lookup[catalogMessageKey(metric.catalogKey)]?.() ?? metric.name;
}

/** Localized catalog label by key (falls back to the key itself). */
export function catalogLabel(key: string): string {
	return lookup[catalogMessageKey(key)]?.() ?? key;
}
