const { defineConfig } = require('cypress');

module.exports = defineConfig({
  e2e: {
    // The Vite dev server (frontend). It forwards /api to the backend on 5000.
    baseUrl: 'http://localhost:5173',
    specPattern: 'cypress/e2e/**/*.cy.js',
    supportFile: 'cypress/support/e2e.js',
    viewportWidth: 1280,
    viewportHeight: 900,
    // Neon is far away: give pages a little more time than the default 4 s.
    defaultCommandTimeout: 15000,
    video: false,
  },
  
});
