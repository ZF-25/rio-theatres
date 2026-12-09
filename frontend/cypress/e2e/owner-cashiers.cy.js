/// <reference types="cypress" />
describe("Owner cashier management", () => {
  const ownerEmail = "owner@test.example";
  const ownerPassword = "Owner-test-password";

  const cashierEmail = `cashier-${Date.now()}@test.example`;
  const cashierPassword = "Cashier-test-password";

  it("creates, assigns, deactivates and reactivates a cashier", () => {
    cy.visit("/staff/login");

    cy.get("#staff-login-email").type(ownerEmail);
    cy.get("#staff-login-password").type(ownerPassword, {
      log: false,
      parseSpecialCharSequences: false,
    });

    cy.contains('button[type="submit"]', /^Log in$/).click();
    cy.location("pathname").should("match", /^\/admin/);

    cy.visit("/admin/cashiers");

    cy.get("#cashier-first-name").type("Test");
    cy.get("#cashier-last-name").type("Cashier");
    cy.get("#cashier-email").type(cashierEmail);
    cy.get("#cashier-password").type(cashierPassword, {
      log: false,
      parseSpecialCharSequences: false,
    });

    cy.contains("button", /^Create cashier$/).click();

    cy.get('[role="status"]')
      .should("contain.text", "Cashier account created for Test Cashier.");

    cy.get('[aria-label="Cashier accounts table"]')
      .contains("tr", cashierEmail)
      .within(() => {
        cy.contains("button", "Assign theater").click();
      });

    cy.get("#cashier-assigned-theater")
      .find("option")
      .then(($options) => {
        const ouluOption = [...$options].find((option) =>
          option.textContent.includes("Oulu")
        );

        expect(ouluOption, "Oulu theater option").to.exist;
        cy.get("#cashier-assigned-theater").select(ouluOption.value);
      });

    cy.contains("button", /^Save assignment$/).click();

    cy.get('[role="status"]')
      .should("contain.text", "Theater assignment saved for Test Cashier.");

    cy.get('[aria-label="Cashier accounts table"]')
      .contains("tr", cashierEmail)
      .within(() => {
        cy.contains("button", "Deactivate").click();
      });

    cy.contains("Deactivate cashier?").should("be.visible");
    cy.contains("button", "Confirm deactivation").click();

    cy.get('[role="status"]')
      .should("contain.text", "Test Cashier deactivated.");

    cy.get('[aria-label="Cashier accounts table"]')
      .contains("tr", cashierEmail)
      .within(() => {
        cy.contains("button", "Activate").click();
      });

    cy.contains("Activate cashier?").should("be.visible");
    cy.contains("button", "Confirm activation").click();

    cy.get('[aria-label="Cashier accounts table"]')
      .contains("tr", cashierEmail)
      .within(() => {
        cy.contains("button", "Deactivate").should("be.visible");
      });
  });
});



