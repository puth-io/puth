import {defineConfig} from 'vitest/config';

export default defineConfig({
    test: {
        // Every test starts a browser on the instance.
        testTimeout: 30000,
    },
});
