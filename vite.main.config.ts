import { defineConfig } from 'vite'

// Processo principal: ESM para Node/Electron. Dependências de runtime ficam externas e são empacotadas pelo electron-builder.
export default defineConfig({
  build: {
    ssr: 'electron/main.ts', outDir: 'dist/main', emptyOutDir: true, target: 'node24', minify: false,
    rollupOptions: { external: ['electron', /^node:/], output: { entryFileNames: 'main.js', format: 'es' } },
  },
  ssr: { external: ['electron', '@anthropic-ai/sdk', '@anthropic-ai/claude-agent-sdk', '@modelcontextprotocol/sdk', 'pg'], noExternal: ['zod', 'yaml'] },
})
