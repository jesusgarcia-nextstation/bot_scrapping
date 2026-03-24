import { defineConfig } from 'vitest/config';

/**
 * Configuración de Vitest para el proyecto de scraping.
 * Ejecuta los tests en entorno Node.js sin iniciar el navegador.
 */
export default defineConfig({
  test: {
    // Entorno de test: node (no necesita navegador)
    environment: 'node',

    // Patrones de archivos de test
    include: ['__tests__/**/*.test.js', '__tests__/**/*.spec.js'],

    // Excluir archivos de test y coverage
    exclude: ['**/node_modules/**', '**/dist/**'],

    // No mostrar globals en el output
    globals: false,

    // Timeout para tests (30 segundos)
    testTimeout: 30000,

    // Hook de setup para cleanup
    setupFiles: [],

    // Opciones de reporter
    reporter: ['default'],

    // No abrir el navegador automáticamente
    browser: {
      enabled: false,
    },

    // Habilitar coverage si se necesita
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
});
