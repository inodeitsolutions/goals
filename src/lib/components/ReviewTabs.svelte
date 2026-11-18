<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	let { active }: { active: 'week' | 'quarter' } = $props();
</script>

<nav class="seg mb-4" aria-label={m.nav_review()}>
	<a class="seg-item {active === 'week' ? 'seg-on' : ''}" href="/review">{m.review_tab_week()}</a>
	<a class="seg-item {active === 'quarter' ? 'seg-on' : ''}" href="/review/quarter"
		>{m.review_tab_quarter()}</a
	>
</nav>
