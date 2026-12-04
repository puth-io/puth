import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globalSetup: ['./test/fixtures.global.ts'],
        // Most tests start a browser of their own, which takes a multiple of its usual time while all workers do.
        testTimeout: 15000,
    },
});
