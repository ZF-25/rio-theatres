/* global describe, it, cy, Cypress */

describe("Customer QR ticket", () => {
  it("downloads a PNG from a confirmed booking in My bookings", () => {
    cy.env(
      ["TEST_CUSTOMER_EMAIL", "TEST_CUSTOMER_PASSWORD", "TEST_BOOKING_REFERENCE"],
      { log: false },
    ).then(({ TEST_CUSTOMER_EMAIL, TEST_CUSTOMER_PASSWORD, TEST_BOOKING_REFERENCE }) => {
      if (!TEST_CUSTOMER_EMAIL || !TEST_CUSTOMER_PASSWORD || !TEST_BOOKING_REFERENCE) {
        throw new Error("Set the test customer credentials and confirmed booking reference.");
      }

      cy.visit("/login");
      cy.get('input[type="email"]').type(TEST_CUSTOMER_EMAIL, { log: false });
      cy.get('input[type="password"]').type(TEST_CUSTOMER_PASSWORD, {
        log: false,
        parseSpecialCharSequences: false,
      });
      cy.contains('button[type="submit"]', /^Log in$/).click();

      cy.contains("header button", /^My bookings$/).click();
      cy.location("pathname").should("eq", "/my-bookings");

      const filename = `rio-ticket-${TEST_BOOKING_REFERENCE}.png`;

      cy.contains(".customer-booking-card", TEST_BOOKING_REFERENCE).within(() => {
        cy.contains("summary", "View ticket details").click();
        cy.contains("Your admission ticket").should("be.visible");
        cy.contains("a", "Download QR")
          .should("have.attr", "download", filename);

        cy.contains("a", "Download QR").click();
      });

      cy.readFile(`${Cypress.config("downloadsFolder")}/${filename}`, "hex")
        .should("match", /^89504e470d0a1a0a/);
    });
  });
});