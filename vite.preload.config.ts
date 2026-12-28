import { defineConfig } from 'vite'

// O preload roda em sandbox, por isso precisa ser CommonJS em arquivo único.
export default defineConfig({
  build: {
    lib: { entry: 'electron/preload.ts', formats: ['cjs'], fileName: () => 'preload.cjs' },
    outDir: 'dist/preload', emptyOutDir: true, minify: false,
    rollupOptions: { external: ['electron'] },
  },
})
