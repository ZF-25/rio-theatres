
/// <reference types="cypress" />

describe("Staff reservation management", () => {
  const ownerEmail = "owner@test.example";
  const ownerPassword = "Owner-test-password";
  const cashierEmail = `e2e-cashier-${Date.now()}@test.example`;
  const cashierPassword = "Cashier-test-password";
  const customerName = `E2E Customer ${Date.now()}`;

  function login(email, password) {
    cy.visit("/staff/login");

    cy.get("#staff-login-email").type(email);
    cy.get("#staff-login-password").type(password, {
      log: false,
      parseSpecialCharSequences: false,
    });

    cy.contains('button[type="submit"]', /^Log in$/).click();
  }

  function findScreeningDate(dayOffset = 0) {
    if (dayOffset > 30) {
      throw new Error("No screenings found in the next 30 days.");
    }

    const date = new Date();
    date.setDate(date.getDate() + dayOffset);

    const dateValue = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");

    cy.contains("label", "Screening date in Finland")
      .find("input")
      .clear()
      .type(dateValue);

    cy.contains("span", /^Screening$/)
    .parent("label")
    .find("select")
      .should("not.be.disabled")
      .find("option")
      .then(($options) => {
        if ($options.length > 1) {
         cy.contains("span", /^Screening$/)
        .parent("label")
        .find("select")
            .select(1);
        } else {
          findScreeningDate(dayOffset + 1);
        }
      });
  }

  it("creates a reservation as an assigned cashier", () => {
    // Create a cashier as the owner.
    login(ownerEmail, ownerPassword);

    cy.location("pathname").should("match", /^\/admin/);
    cy.visit("/admin/cashiers");

    cy.get("#cashier-first-name").type("E2E");
    cy.get("#cashier-last-name").type("Cashier");
    cy.get("#cashier-email").type(cashierEmail);
    cy.get("#cashier-password").type(cashierPassword, {
      log: false,
      parseSpecialCharSequences: false,
    });

    cy.contains("button", /^Create cashier$/).click();

    cy.get('[role="status"]')
      .should("contain.text", "Cashier account created");

    // Assign the cashier to Rio Oulu.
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
      .should("contain.text", "Theater assignment saved");

    // Log out as owner and log in as cashier.
    cy.contains("button", "Log out of staff account").click();
    cy.location("pathname").should("eq", "/staff/login");

    login(cashierEmail, cashierPassword);
    cy.location("pathname").should("eq", "/cashier");

    // Open the reservation editor.
    cy.contains("button", "New reservation").click();
    cy.contains("Choose seats").should("be.visible");

    // Select a screening at Rio Oulu.
    cy.contains("label", "Theater")
      .find("select")
      .select("Rio Oulu");

    findScreeningDate();

    cy.contains("button", /^Choose seats$/).click();

    // Select an available seat.
    cy.get('[aria-label="Reservation seat map"]')
      .should("be.visible")
      .find('button[aria-label$="available"]')
      .first()
      .should("be.enabled")
      .click();

    // Create the reservation.
    cy.get("#reservation-customer-name").type(customerName);

    cy.contains("button", /^Create reservation$/)
      .should("be.enabled")
      .click();

    cy.contains(customerName).should("be.visible");
  });
});
