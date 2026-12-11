/**
 * Give an existing user the admin role (or take it away).
 *
 *   npm run make-admin -- someone@example.com
 *   npm run make-admin -- someone@example.com --revoke
 */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/database.types';

try {
	process.loadEnvFile('.env');
} catch {
	// no .env: rely on the process environment
}

const [email, flag] = process.argv.slice(2);
const url = process.env.PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;

if (!email) {
	console.error('Usage: npm run make-admin -- <email> [--revoke]');
	process.exit(1);
}
if (!url || !secretKey) {
	console.error('Set PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (see .env.example).');
	process.exit(1);
}

const db = createClient<Database>(url, secretKey, {
	auth: { persistSession: false, autoRefreshToken: false }
});
const role = flag === '--revoke' ? 'customer' : 'admin';

const { data, error } = await db
	.from('profiles')
	.update({ role })
	.eq('email', email.trim().toLowerCase())
	.select('email, role');

if (error) {
	console.error(error.message);
	process.exit(1);
}
if (!data.length) {
	console.error(`No user with email ${email}. Register in the app first.`);
	process.exit(1);
}
console.log(`${data[0].email} is now ${data[0].role}.`);
