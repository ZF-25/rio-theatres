// A guest books two seats: backend quote and hold countdown, Stripe payment,
// confirmed booking with QR ticket.
describe('Customer booking journey', () => {
  it('shows the price from the backend and a hold countdown', () => {
    cy.upcomingScreening(0).then((screening) => {
      cy.intercept('POST', '/api/v1/holds').as('createHold');
      cy.visit(`/screenings/${screening.id}/seats`);

      // The page starts with 1 adult ticket; add 1 child.
      cy.get('button[aria-label="Add one child ticket"]').click();
      cy.get('button[aria-label$=", available"]').first().click();
      cy.get('button[aria-label$=", available"]').first().click();
      cy.contains('Your seats are selected');
      cy.contains('button', 'Continue to checkout').click();

      cy.wait('@createHold').then(({ response }) => {
        expect(response.statusCode).to.eq(201);
        const { quote } = response.body.data;
        expect(quote.childUnitPriceCents).to.eq(Math.floor((quote.adultUnitPriceCents + 1) / 2));
        cy.location('pathname').should('match', /^\/checkout\//);
        cy.contains('Adult × 1');
        cy.contains('Child × 1');
        cy.contains(`€${(quote.totalCents / 100).toFixed(2)}`);
      });
      cy.get('[role="timer"]').should('be.visible');
    });
  });

  it('a guest pays with Stripe and gets a confirmed booking with a QR ticket', () => {
    cy.upcomingScreening(1).then((screening) => {
      cy.intercept('POST', '/api/v1/bookings').as('createBooking');
      // Stand-in for Stripe's payment page (the test cannot pay on the real one).
      cy.intercept('GET', 'https://checkout.stripe.com/**', {
        statusCode: 200,
        headers: { 'content-type': 'text/html' },
        body: '<h1>Fake Stripe payment page</h1>',
      });

      cy.visit(`/screenings/${screening.id}/seats`);
      cy.get('button[aria-label$=", available"]').first().click();
      cy.contains('button', 'Continue to checkout').click();

      cy.get('#checkout-name').clear().type('E2E Guest');
      cy.get('#checkout-email').clear().type('e2e.guest@test.example');
      cy.contains('button', /^Continue to payment/).click();

      cy.wait('@createBooking').then(({ response }) => {
        expect(response.statusCode).to.eq(201);
        expect(response.body.data.bookingStatus).to.eq('pending');
        expect(response.body.data.isGuest).to.eq(true);
        const { reference } = response.body.data;

        // The browser went to Stripe; now the customer "pays" there.
        cy.payOnStripe(reference);
        cy.visit(`/bookings/${reference}/confirmation?checkout=success`);

        cy.contains('h1', 'Your booking is confirmed');
        cy.contains(reference);
        cy.get(`img[alt="Ticket QR for booking ${reference}"]`).should('be.visible');
        cy.contains('Download QR');
      });
    });
  });
});
