import type { EmailOtpType } from '@supabase/supabase-js';
import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * Target of the signup confirmation email. Handles both link styles:
 * - ?token_hash=...&type=email  (custom email template, works in any browser)
 * - ?code=...                   (default PKCE link, must open in the browser that signed up)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	const tokenHash = url.searchParams.get('token_hash');
	const type = url.searchParams.get('type') as EmailOtpType | null;
	const code = url.searchParams.get('code');

	if (tokenHash && type) {
		const { error } = await locals.supabase.auth.verifyOtp({ token_hash: tokenHash, type });
		if (!error) redirect(303, '/trade-in');
	} else if (code) {
		const { error } = await locals.supabase.auth.exchangeCodeForSession(code);
		if (!error) redirect(303, '/trade-in');
	}

	redirect(303, '/auth?error=confirm');
};
