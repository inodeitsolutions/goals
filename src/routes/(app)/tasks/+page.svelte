<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import TaskBoard from '../../../lib/components/TaskBoard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
	<h1 class="text-2xl font-semibold">{m.tasks_title()}</h1>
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

{#key data.goalId}
	<TaskBoard
		tasks={data.tasks}
		today={data.today}
		weekStart={data.weekStart}
		showGoals={!data.goalId}
	/>
{/key}
