import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => (value ? value : undefined);

export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: {
		public: true,
		description: 'Supabase API URL, e.g. http://127.0.0.1:54321 for the local stack.'
	},
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: {
		public: true,
		description: 'Supabase publishable (anon) key. Safe for the browser: RLS protects the data.'
	},
	SUPABASE_SECRET_KEY: {
		description:
			'Supabase secret (service role) key. Server only: writes LLM appraisals, bypassing RLS.'
	},
	LLM_BASE_URL: {
		schema: (value) => value || 'https://api.openai.com/v1',
		description:
			'Base URL of an OpenAI-compatible API (OpenAI, OpenRouter, Ollama, vLLM, LM Studio, ...). Default https://api.openai.com/v1.'
	},
	LLM_API_KEY: {
		schema: optional,
		description: 'API key for LLM_BASE_URL. Local servers such as Ollama usually ignore it.'
	},
	LLM_MODEL: {
		schema: optional,
		description:
			'A vision-capable model on that endpoint. If unset, new items skip the AI appraisal and go straight to manual review.'
	},
	LLM_JSON_MODE: {
		schema: (value) => {
			const mode = value || 'json_schema';
			if (mode !== 'json_schema' && mode !== 'json_object') {
				throw new Error('LLM_JSON_MODE must be json_schema or json_object');
			}
			return mode;
		},
		description:
			'json_schema (structured outputs, default) or json_object for endpoints that only support JSON mode.'
	},
	BUYIN_PAYOUT_RATE: {
		schema: (value) => {
			const rate = value === undefined || value === '' ? 0.85 : Number(value);
			if (!(rate > 0 && rate <= 1)) throw new Error('BUYIN_PAYOUT_RATE must be in (0, 1]');
			return rate;
		},
		description: 'Share of the melt value offered to the customer (default 0.85).'
	}
});
