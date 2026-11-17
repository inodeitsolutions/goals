<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import TaskBoard from '../../../lib/components/TaskBoard.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const taskErrors = $derived({
		auth: m.task_error_auth(),
		rate_limited: m.task_error_rate(),
		failed: m.task_error_failed(),
		unsupported: m.task_error_unsupported(),
		not_found: m.task_error_not_found()
	});
</script>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<h1 class="page-title">{m.tasks_title()}</h1>
	<form method="GET">
		<select
			class="input w-auto"
			name="goal"
			value={data.goalId}
			onchange={(e) => e.currentTarget.form?.requestSubmit()}
			aria-label={m.all_goals()}
		>
			<option value="">{m.all_goals()}</option>
			{#each data.goals as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
		</select>
	</form>
</div>

{#if form && 'taskError' in form}
	<p class="error-text mb-2">{taskErrors[form.taskError as keyof typeof taskErrors]}</p>
{/if}

{#key data.goalId}
	<TaskBoard
		tasks={data.tasks}
		today={data.today}
		weekStart={data.weekStart}
		showGoals={!data.goalId}
		completeAction="?/complete"
	/>
{/key}
