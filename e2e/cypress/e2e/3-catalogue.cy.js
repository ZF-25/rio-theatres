// The catalogue shows real movies from the backend.
describe('Catalogue', () => {
  it('the home page lists movies from the database', () => {
    cy.request(`http://localhost:5000/api/v1/movies?pageSize=5`).its('body.data').then((movies) => {
      cy.visit('/');
      cy.contains(movies[0].title);
    });
  });

  it('a movie page shows the movie and its screenings', () => {
    cy.upcomingScreening(4).then((screening) => {
      cy.request(`http://localhost:5000/api/v1/movies/${screening.movieId}`).its('body.data').then((movie) => {
        cy.visit(`/movies/${movie.id}`);
        cy.contains('h1', movie.title);
        cy.contains('Choose cinema, room & screening');
      });
    });
  });
});
