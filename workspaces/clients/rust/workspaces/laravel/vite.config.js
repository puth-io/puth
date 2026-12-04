import vue from '@vitejs/plugin-vue';
import laravel from 'laravel-vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
    plugins: [laravel({ input: 'resources/js/app.js', refresh: false }), vue()],
    define: {
        // Puth's Vue assertions read the component of an element, which Vue only attaches with its devtools.
        __VUE_PROD_DEVTOOLS__: true,
    },
});
