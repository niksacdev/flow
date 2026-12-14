import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-model-guide',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'models.txt',
          source: readFileSync('docs/MODELS.md'),
        })
      },
      configureServer(server) {
        server.middlewares.use('/models.txt', (_req, res) => {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end(readFileSync('docs/MODELS.md'))
        })
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'prosemirror', test: /node_modules\/prosemirror-/ },
            { name: 'editor', test: /node_modules\/(?:@tiptap|@floating-ui)/ },
          ],
        },
      },
    },
  },
})
