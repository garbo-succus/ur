import { defineConfig } from 'vite';
import wasm from 'vite-plugin-wasm';

export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [wasm()],
  build: {
    target: 'esnext',
    lib: { entry: 'plugin/main.ts', formats: ['es'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
