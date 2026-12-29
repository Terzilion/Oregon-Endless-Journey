export default {
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 16000000, chunkSizeWarningLimit: 9000 },
  worker: { format: 'iife' },
}
