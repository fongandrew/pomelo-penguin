import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: true,
	forbidOnly: !!process.env['CI'],
	retries: process.env['CI'] ? 2 : 0,
	reporter: 'list',
	use: {
		baseURL: 'http://localhost:3000',
		trace: 'on-first-retry',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
	],
	// Two servers: the static site, and the netplay relay the net-lab specs
	// drive real sockets against. The Node adapter rather than `wrangler dev`
	// because it starts in milliseconds instead of ~15s — the Durable Object
	// adapter has its own coverage in `npm run test:do`.
	webServer: [
		{
			command: 'npm run dev',
			url: 'http://localhost:3000',
			reuseExistingServer: !process.env['CI'],
			stdout: 'ignore',
			stderr: 'pipe',
		},
		{
			command: 'npm run dev:server:node',
			url: 'http://127.0.0.1:8788/health',
			reuseExistingServer: !process.env['CI'],
			stdout: 'ignore',
			stderr: 'pipe',
		},
	],
});
