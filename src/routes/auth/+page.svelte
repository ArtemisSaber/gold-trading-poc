<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let mode = $state<'login' | 'register'>('login');
	let pending = $state(false);

	$effect(() => {
		if (form?.mode) mode = form.mode;
	});
</script>

<div class="wrap">
	<div class="card">
		<div class="tabs">
			<button type="button" class:active={mode === 'login'} onclick={() => (mode = 'login')}>
				Sign in
			</button>
			<button type="button" class:active={mode === 'register'} onclick={() => (mode = 'register')}>
				Create account
			</button>
		</div>

		{#if data.confirmError}
			<p class="error">That confirmation link is invalid or has expired. Try signing in.</p>
		{/if}

		{#if form && 'checkEmail' in form && form.checkEmail}
			<p>
				Account created. We sent a confirmation link to <strong>{form.email}</strong>. Open it to
				finish signing up.
			</p>
		{:else}
			<form
				method="POST"
				action={mode === 'login' ? '?/login' : '?/register'}
				use:enhance={() => {
					pending = true;
					return async ({ update }) => {
						await update({ reset: false });
						pending = false;
					};
				}}
			>
				{#if data.next}<input type="hidden" name="next" value={data.next} />{/if}
				<label class="field">
					<span class="label">Email</span>
					<!-- defaultValue, not value: hydration must not wipe what was already typed -->
					<input
						name="email"
						type="email"
						autocomplete="email"
						required
						defaultValue={form && 'email' in form ? form.email : ''}
					/>
				</label>
				<label class="field">
					<span class="label">Password</span>
					<input
						name="password"
						type="password"
						autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
						minlength={mode === 'register' ? 8 : undefined}
						required
					/>
				</label>
				{#if form && 'error' in form && form.error}<p class="error">{form.error}</p>{/if}
				<button disabled={pending}>
					{#if pending}Please wait…{:else if mode === 'login'}Sign in{:else}Create account{/if}
				</button>
			</form>
		{/if}
	</div>
</div>

<style>
	.wrap {
		max-width: 24rem;
		margin: 1rem auto;
	}
	.tabs {
		display: flex;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}
	.tabs button {
		flex: 1;
		font-weight: 500;
		background: #fff;
		color: var(--muted);
		border-color: var(--border);
	}
	.tabs button.active {
		color: var(--gold-strong);
		border-color: var(--gold-strong);
		background: var(--gold-soft);
		font-weight: 600;
	}
	form {
		display: grid;
		gap: 0.9rem;
	}
</style>
