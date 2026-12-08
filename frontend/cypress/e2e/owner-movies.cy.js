/* global describe, it, cy, expect */

describe("Owner movie management", () => {
  it("finds Inception on TMDB and reports that it is already in the catalogue", () => {
    cy.env(["TEST_OWNER_EMAIL", "TEST_OWNER_PASSWORD"], { log: false })
      .then(({ TEST_OWNER_EMAIL, TEST_OWNER_PASSWORD }) => {
        if (!TEST_OWNER_EMAIL || !TEST_OWNER_PASSWORD) {
          throw new Error("Set the test Owner credentials before launching Cypress.");
        }

        cy.visit("/staff/login");
        cy.get('input[type="email"]').type(TEST_OWNER_EMAIL, { log: false });
        cy.get('input[type="password"]').type(TEST_OWNER_PASSWORD, {
          log: false,
          parseSpecialCharSequences: false,
        });
        cy.contains('button[type="submit"]', /^Log in$/).click();
      });

    cy.contains("header button", /^Movies$/).click();
    cy.location("pathname").should("eq", "/admin/movies");
    cy.contains("button", /^Add movie$/).click();

    cy.intercept("GET", "**/api/v1/owner/movies/tmdb/search*").as("tmdbSearch");
    cy.intercept("POST", "**/api/v1/owner/movies/import").as("tmdbImport");

    cy.get('section[aria-labelledby="admin-movie-import-heading"]').within(() => {
      cy.get('input[type="search"]').type("Inception");
      cy.contains("button", /^Search TMDB$/).click();
      cy.wait("@tmdbSearch").its("response.statusCode").should("eq", 200);
      cy.get('button[aria-label="Import Inception"]').first().click();
      cy.wait("@tmdbImport").then(({ response }) => {
        expect(response.statusCode).to.equal(200);
        expect(response.body.alreadyImported).to.equal(true);
      });
      cy.contains("Inception is already in the catalogue.").should("be.visible");
    });
  });
});