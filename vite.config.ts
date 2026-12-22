import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig(({ command }) => ({
  resolve: {
    alias: {
      '@core': resolve(import.meta.dirname, 'src/core'),
      '@ecs': resolve(import.meta.dirname, 'src/ecs'),
      '@rendering': resolve(import.meta.dirname, 'src/rendering'),
      '@physics': resolve(import.meta.dirname, 'src/physics'),
      '@ai': resolve(import.meta.dirname, 'src/ai'),
      '@weapons': resolve(import.meta.dirname, 'src/weapons'),
      '@combat': resolve(import.meta.dirname, 'src/combat'),
      '@networking': resolve(import.meta.dirname, 'src/networking'),
      '@procedural': resolve(import.meta.dirname, 'src/procedural'),
      '@ui': resolve(import.meta.dirname, 'src/ui'),
      '@audio': resolve(import.meta.dirname, 'src/audio'),
      '@meta': resolve(import.meta.dirname, 'src/meta'),
      '@shared': resolve(import.meta.dirname, 'src/shared'),
      '@entities': resolve(import.meta.dirname, 'src/entities'),
      '@data': resolve(import.meta.dirname, 'data'),
    },
  },
  server: {
    port: 3000,
    open: true,
    allowedHosts: true, // needed for mobile testing via network/docker
  },
  base: command === 'build' ? '/game/' : '/',
  build: {
    target: 'esnext',
    outDir: 'dist/game',
    sourcemap: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ },
            { name: 'bitecs', test: /node_modules[\\/]bitecs[\\/]/ },
            { name: 'nakama', test: /node_modules[\\/]@heroiclabs[\\/]/ },
          ],
        },
      },
    },
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV),
  },
}));
