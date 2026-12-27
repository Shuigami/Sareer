import { defineConfig } from 'vite';

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'comment-ca-marche.html'] } },
  // Le modèle vit dans ../models, partagé avec l'entraînement.
  server: { fs: { allow: ['..'] } },
  // Le pré-bundling casse le chargement du .wasm situé à côté de mujoco.js.
  optimizeDeps: { exclude: ['@mujoco/mujoco'] },
});
