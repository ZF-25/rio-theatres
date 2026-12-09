// Shared helpers for the Rio Theaters Cypress tests.
// They talk to the E2E test backend (backend: npm run e2e:server).

// The E2E test backend (backend: npm run e2e:server).
const api = () => 'http://localhost:5000';

// An upcoming screening with free seats. Use a different n in each test so
// tests never compete for the same seats.
Cypress.Commands.add('upcomingScreening', (n = 0) =>
  cy.request(`${api()}/__e2e/screening?n=${n}`).its('body')
);

// The seat map exactly as the backend sends it.
Cypress.Commands.add('seatMap', (screeningId) =>
  cy.request(`${api()}/api/v1/screenings/${screeningId}/seats`).its('body.data.seats')
);

// Another customer (a separate session) holds one seat through the real API.
Cypress.Commands.add('otherCustomerHolds', (screeningId, seatId) =>
  cy.request('POST', `${api()}/__e2e/hold-seat`, { screeningId, seatId }).its('status').should('eq', 201)
);

// Simulates paying on Stripe's page: the fake Stripe marks the session paid
// and sends the signed checkout.session.completed webhook to the backend.
Cypress.Commands.add('payOnStripe', (reference) =>
  cy.request('POST', `${api()}/__e2e/pay/${reference}`).its('body.result').should('eq', 'confirmed')
);

// Seat buttons are labelled like "Row 3, seat 25, available".
Cypress.Commands.add('seatButton', (seat, status) =>
  cy.get(`button[aria-label="Row ${seat.rowLabel}, seat ${seat.label}, ${status}"]`)
);
