const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DOMAIN = process.env.DOMAIN || 'http://localhost:3000';

// Create a Stripe Checkout Session for the $9/mo Pro plan
app.post('/create-checkout-session', async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            recurring: { interval: 'month' },
            product_data: {
              name: 'MathBot Pro',
              description: 'Unlimited questions, practice problems, SAT/ACT prep',
              images: [],
            },
            unit_amount: 900, // $9.00 in cents
          },
          quantity: 1,
        },
      ],
      success_url: `${DOMAIN}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${DOMAIN}/#pricing`,
      // Collect email so you can identify the user
      customer_email: req.body.email || undefined,
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error('Stripe error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Webhook: Stripe calls this when payment succeeds, subscription cancels, etc.
// Use raw body for signature verification
app.post(
  '/webhook',
  express.raw({ type: 'application/json' }),
  (req, res) => {
    const sig = req.headers['stripe-signature'];
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error('Webhook signature failed:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    switch (event.type) {
      case 'checkout.session.completed':
        // Payment succeeded — grant Pro access here
        // e.g. save event.data.object.customer_email to your DB
        console.log('✅ New Pro subscriber:', event.data.object.customer_email);
        break;

      case 'customer.subscription.deleted':
        // Subscription cancelled — revoke Pro access
        console.log('❌ Subscription cancelled:', event.data.object.customer);
        break;

      case 'invoice.payment_failed':
        // Payment failed — notify user
        console.log('⚠️  Payment failed for:', event.data.object.customer_email);
        break;
    }

    res.json({ received: true });
  }
);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`MathBot server running on port ${PORT}`));
