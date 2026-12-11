import { createServerClient } from '@supabase/ssr';
import { error, redirect } from '@sveltejs/kit';
import { sequence, type Handle } from '@sveltejs/kit/hooks';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import type { Database } from '#lib/database.types.ts';

const supabase: Handle = async ({ event, resolve }) => {
	event.locals.supabase = createServerClient<Database>(
		PUBLIC_SUPABASE_URL,
		PUBLIC_SUPABASE_PUBLISHABLE_KEY,
		{
			cookies: {
				getAll: () => event.cookies.getAll(),
				setAll: (cookiesToSet, headers) => {
					for (const { name, value, options } of cookiesToSet) {
						event.cookies.set(name, value, { ...options, path: '/' });
					}
					// Cache-Control etc., so a CDN never caches a response that refreshed a session.
					try {
						event.setHeaders(headers);
					} catch {
						// already set by an earlier refresh in this request
					}
				}
			}
		}
	);

	return resolve(event, {
		filterSerializedResponseHeaders: (name) =>
			name === 'content-range' || name === 'x-supabase-api-version'
	});
};

const auth: Handle = async ({ event, resolve }) => {
	// getUser() asks the Auth server, so a forged or revoked cookie is not trusted.
	const {
		data: { user }
	} = await event.locals.supabase.auth.getUser();
	event.locals.user = user;
	event.locals.role = null;

	if (user) {
		const { data: profile } = await event.locals.supabase
			.from('profiles')
			.select('role')
			.eq('id', user.id)
			.maybeSingle();
		event.locals.role = profile?.role === 'admin' ? 'admin' : 'customer';
	}

	const path = event.url.pathname;
	const needsLogin = path.startsWith('/trade-in') || path.startsWith('/admin');

	if (needsLogin && !user) {
		redirect(303, `/auth?next=${encodeURIComponent(path)}`);
	}
	if (path.startsWith('/admin') && event.locals.role !== 'admin') {
		error(403, 'Admins only');
	}
	if (path === '/auth' && user) {
		redirect(303, event.locals.role === 'admin' ? '/admin' : '/trade-in');
	}

	return resolve(event);
};

export const handle = sequence(supabase, auth);
