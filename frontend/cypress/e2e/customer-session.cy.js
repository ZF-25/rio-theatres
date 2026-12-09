/* global describe, it, cy */

describe("Customer session", () => {
  it("keeps the customer signed in after refresh and requires login after logout", () => {
    cy.env(["TEST_CUSTOMER_EMAIL", "TEST_CUSTOMER_PASSWORD"], {
      log: false,
    }).then(({ TEST_CUSTOMER_EMAIL, TEST_CUSTOMER_PASSWORD }) => {
      if (!TEST_CUSTOMER_EMAIL || !TEST_CUSTOMER_PASSWORD) {
        throw new Error("Set the test customer credentials before launching Cypress.");
      }

      cy.visit("/login");
      cy.get('input[type="email"]').type(TEST_CUSTOMER_EMAIL, { log: false });
      cy.get('input[type="password"]').type(TEST_CUSTOMER_PASSWORD, { log: false });
      cy.contains('button[type="submit"]', /^Log in$/).click();
    });

    cy.contains("header button", /^My bookings$/).click();
    cy.location("pathname").should("eq", "/my-bookings");

    cy.reload();
    cy.contains("header button", /^My bookings$/).should("be.visible");
    cy.location("pathname").should("eq", "/my-bookings");

    cy.contains("header button", /^Log out$/).click();
    cy.contains("header button", /^Log in$/).should("be.visible");

    cy.visit("/my-bookings");
    cy.location("pathname").should("eq", "/login");
  });
});