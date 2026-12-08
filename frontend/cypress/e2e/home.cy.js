/* global describe, it, cy */

describe("Customer navigation", () => {
  it("opens the login page from the homepage", () => {
    cy.visit("/");
    cy.contains("button", "Log in").click();
    cy.location("pathname").should("eq", "/login");
  });
});