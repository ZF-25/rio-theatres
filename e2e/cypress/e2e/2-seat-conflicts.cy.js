// Two customers can never hold the same seat.
describe('Seat conflicts', () => {
  it("a seat another customer is holding can't be chosen", () => {
    cy.upcomingScreening(2).then((screening) => {
      cy.seatMap(screening.id).then((seats) => {
        const seat = seats.find((s) => s.status === 'available');
        cy.otherCustomerHolds(screening.id, seat.id);

        cy.visit(`/screenings/${screening.id}/seats`);
        cy.seatButton(seat, 'temporarily held').should('be.disabled');
      });
    });
  });

  it('if someone takes the seat first, Continue gets "no longer available"', () => {
    cy.upcomingScreening(3).then((screening) => {
      cy.seatMap(screening.id).then((seats) => {
        const seat = seats.find((s) => s.status === 'available');
        cy.intercept('POST', '/api/v1/holds').as('createHold');

        cy.visit(`/screenings/${screening.id}/seats`);
        cy.seatButton(seat, 'available').click();
        // Another customer is faster.
        cy.otherCustomerHolds(screening.id, seat.id);
        cy.contains('button', 'Continue to checkout').click();

        cy.wait('@createHold').its('response.statusCode').should('eq', 409);
        cy.contains('Some of the selected seats are no longer available.');
        cy.location('pathname').should('include', '/seats');
      });
    });
  });
});
