import { m } from '#lib/paraglide/messages.js';

/** Localized text for a task action error code (see services/task-actions.ts). */
export function taskErrorText(code: unknown): string {
	switch (code) {
		case 'auth':
			return m.task_error_auth();
		case 'rate_limited':
			return m.task_error_rate();
		case 'unsupported':
			return m.task_error_unsupported();
		case 'not_found':
			return m.task_error_not_found();
		case 'recurring':
			return m.task_error_recurring();
		default:
			return m.task_error_failed();
	}
}
