import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

/** Only same-site paths, never "//evil.example" or absolute URLs. */
function safeNext(value: FormDataEntryValue | string | null): string | null {
	return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

function credentials(form: FormData) {
	const email = String(form.get('email') ?? '').trim();
	const password = String(form.get('password') ?? '');
	return { email, password };
}

export const load: PageServerLoad = ({ url }) => ({
	next: safeNext(url.searchParams.get('next')),
	confirmError: url.searchParams.get('error') === 'confirm'
});

export const actions: Actions = {
	login: async ({ request, locals }) => {
		const form = await request.formData();
		const { email, password } = credentials(form);
		if (!email || !password) {
			return fail(400, { mode: 'login' as const, email, error: 'Enter your email and password.' });
		}

		const { error } = await locals.supabase.auth.signInWithPassword({ email, password });
		if (error) return fail(400, { mode: 'login' as const, email, error: error.message });

		redirect(303, safeNext(form.get('next')) ?? '/trade-in');
	},

	register: async ({ request, locals, url }) => {
		const form = await request.formData();
		const { email, password } = credentials(form);
		if (!email || password.length < 8) {
			return fail(400, {
				mode: 'register' as const,
				email,
				error: 'Enter an email and a password of at least 8 characters.'
			});
		}

		const { data, error } = await locals.supabase.auth.signUp({
			email,
			password,
			options: { emailRedirectTo: `${url.origin}/auth/confirm` }
		});
		if (error) return fail(400, { mode: 'register' as const, email, error: error.message });

		// With email confirmation on (the hosted default) there is no session until the link is clicked.
		if (!data.session) {
			return { mode: 'register' as const, email, checkEmail: true };
		}
		redirect(303, '/trade-in');
	}
};
