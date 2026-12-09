// Replaces the network calls of the Stripe SDK with an in-memory fake.
// Webhook signature checking (stripe.webhooks) stays REAL, so the tests
// prove that unsigned or tampered webhooks are rejected.
//
// Must be required before the backend's own code loads the `stripe` package.
const Module = require('module');

const fake = {
  sessions: new Map(), // id -> session object as Stripe would return it
  calls: [],           // [method, ...args] for assertions
  failNextCreate: false,
  failRetrieve: false,
  reset() {
    this.sessions.clear();
    this.calls.length = 0;
    this.failNextCreate = false;
    this.failRetrieve = false;
  },
  // Simulate the customer paying on the Stripe page.
  markPaid(sessionId, paymentIntent = `pi_${sessionId}`) {
    Object.assign(this.sessions.get(sessionId), { status: 'complete', payment_status: 'paid', payment_intent: paymentIntent });
    return this.sessions.get(sessionId);
  },
  markExpired(sessionId) {
    Object.assign(this.sessions.get(sessionId), { status: 'expired' });
    return this.sessions.get(sessionId);
  },
};

let counter = 0;
const originalLoad = Module._load;

Module._load = function load(request, ...rest) {
  const real = originalLoad.call(this, request, ...rest);
  if (request !== 'stripe') return real;

  return class FakeStripe extends real {
    constructor(...args) {
      super(...args);
      this.checkout = {
        sessions: {
          create: async (params, options) => {
            fake.calls.push(['sessions.create', params, options]);
            if (fake.failNextCreate) {
              fake.failNextCreate = false;
              throw new Error('Stripe is unreachable (test)');
            }
            counter += 1;
            const id = `cs_test_mock_${Date.now()}_${counter}`;
            const session = {
              id,
              object: 'checkout.session',
              url: `https://checkout.stripe.com/c/pay/${id}`,
              status: 'open',
              payment_status: 'unpaid',
              payment_intent: null,
              expires_at: params.expires_at,
              created: Math.floor(Date.now() / 1000),
              metadata: params.metadata || {},
            };
            fake.sessions.set(id, session);
            return { ...session };
          },
          retrieve: async (id) => {
            fake.calls.push(['sessions.retrieve', id]);
            if (fake.failRetrieve) throw new Error('Stripe is unreachable (test)');
            const session = fake.sessions.get(id);
            if (!session) throw new Error(`No such checkout.session: ${id}`);
            return { ...session };
          },
          expire: async (id) => {
            fake.calls.push(['sessions.expire', id]);
            const session = fake.sessions.get(id);
            if (session) session.status = 'expired';
            return { id, status: 'expired' };
          },
        },
      };
      this.refunds = {
        create: async (params, options) => {
          fake.calls.push(['refunds.create', params, options]);
          return { id: `re_test_${counter}`, status: 'succeeded' };
        },
      };
    }
  };
};

module.exports = fake;
