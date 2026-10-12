import eslint from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import html from 'eslint-plugin-html';
import importPlugin from 'eslint-plugin-import';
import prettierPlugin from 'eslint-plugin-prettier';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import unusedImports from 'eslint-plugin-unused-imports';
import globals from 'globals';

export default [
	{
		ignores: [
			'node_modules/**',
			'.netlify/**',
			'**/.wrangler/**',
			'dist/**',
			'public/img/**',
			'docs/**',
			'public/**/vendor/**',
		],
	},

	eslint.configs.recommended,

	{
		linterOptions: {
			reportUnusedDisableDirectives: true,
		},
	},

	// Inline <script> blocks in .html files
	{
		files: ['public/**/*.html'],
		plugins: { html },
	},

	// Base rules for all JS (and HTML inline scripts)
	{
		files: [
			'public/**/*.{js,html}',
			'tests/**/*.js',
			'scripts/**/*.js',
			'packages/**/*.js',
			'server/**/*.js',
		],
		languageOptions: {
			ecmaVersion: 2022,
			sourceType: 'module',
			globals: {
				...globals.browser,
			},
		},
		plugins: {
			'simple-import-sort': simpleImportSort,
			'unused-imports': unusedImports,
			prettier: prettierPlugin,
			...importPlugin.flatConfigs?.recommended.plugins,
		},
		rules: {
			'no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
				},
			],
			'unused-imports/no-unused-imports': 'error',
			'prefer-const': ['error', { destructuring: 'all' }],
			eqeqeq: 'error',
			'no-var': 'error',
			'no-implicit-globals': 'error',

			// Import hygiene
			'import/no-cycle': ['error', { ignoreExternal: true }],
			'import/no-duplicates': 'error',
			'import/first': 'error',
			'import/newline-after-import': 'error',
			'simple-import-sort/imports': 'error',
			'simple-import-sort/exports': 'error',

			// Prettier as a lint rule
			'prettier/prettier': 'error',
		},
	},

	// Tests + standalone scripts get node globals (process, console, Buffer…).
	{
		files: ['tests/**/*.js', 'scripts/**/*.js', 'server/dev/**/*.js'],
		languageOptions: {
			globals: {
				...globals.node,
			},
		},
	},

	// Cloudflare Workers runtime globals. Not in the `globals` package, and
	// deliberately not applied to packages/netplay — the shared modules must run
	// unchanged in a browser, so they may not reach for any of these.
	{
		files: ['server/src/**/*.js'],
		languageOptions: {
			globals: {
				WebSocketPair: 'readonly',
				WebSocketRequestResponsePair: 'readonly',
				DurableObject: 'readonly',
				DurableObjectState: 'readonly',
				Response: 'readonly',
				Request: 'readonly',
				URL: 'readonly',
				crypto: 'readonly',
				console: 'readonly',
			},
		},
	},

	// Service workers run in a separate global scope (self, caches, clients…).
	{
		files: ['public/**/sw.js'],
		languageOptions: {
			globals: {
				...globals.serviceworker,
			},
		},
	},

	// Disable formatting rules that conflict with Prettier — must come last
	prettierConfig,
];
