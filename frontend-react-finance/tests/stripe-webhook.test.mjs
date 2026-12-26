import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import Stripe from 'stripe';

const webhookSecret = 'whsec_test_only';
const stripe = new Stripe('sk_test_only');

async function scenario(context, { lookupStatus = 200, updateStatus = 204, signature = true } = {}) {
  for (const [name, value] of Object.entries({
    STRIPE_SECRET_KEY: 'sk_test_only',
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
  })) {
    const previous = process.env[name];
    process.env[name] = value;
    context.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
  }
  const calls = [];
  context.mock.method(console, 'error', () => {});
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: String(url), method: options.method });
    if (options.method === 'GET') {
      return new Response(JSON.stringify(lookupStatus === 200 ? [{ id: 'user-1' }] : { message: 'private database detail' }), {
        status: lookupStatus, headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(updateStatus === 204 ? null : JSON.stringify({ message: 'private database detail' }), {
      status: updateStatus, headers: { 'content-type': 'application/json' },
    });
  });
  const { default: handler } = await import(`../api/stripe-webhook.ts?case=${encodeURIComponent(context.name)}`);
  const payload = JSON.stringify({
    id: 'evt_test', type: 'customer.subscription.updated',
    data: { object: { id: 'sub_test', customer: 'cus_test', status: 'active', items: { data: [] } } },
  });
  const request = Readable.from([payload]);
  request.method = 'POST';
  request.headers = { 'stripe-signature': signature ? stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret }) : 'invalid' };
  const response = {
    statusCode: 200, body: undefined,
    setHeader() {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
  await handler(request, response);
  return { response, calls };
}

test('webhook acknowledges an event after the database update succeeds', async (context) => {
  const { response, calls } = await scenario(context);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { received: true });
  assert.deepEqual(calls.map(({ method }) => method), ['GET', 'PATCH']);
});

test('webhook returns a retryable failure when the database lookup fails', async (context) => {
  const { response, calls } = await scenario(context, { lookupStatus: 500 });
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, { error: 'Webhook failed' });
  assert.deepEqual(calls.map(({ method }) => method), ['GET']);
});

test('webhook returns a retryable failure when the database update fails', async (context) => {
  const { response, calls } = await scenario(context, { updateStatus: 500 });
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, { error: 'Webhook failed' });
  assert.deepEqual(calls.map(({ method }) => method), ['GET', 'PATCH']);
});

test('webhook rejects an invalid signature before accessing the database', async (context) => {
  const { response, calls } = await scenario(context, { signature: false });
  assert.equal(response.statusCode, 400);
  assert.equal(calls.length, 0);
});
