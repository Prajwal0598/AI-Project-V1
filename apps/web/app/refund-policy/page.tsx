import { LegalPage, LEGAL_ENTITY_NAME } from "../../components/legal-page";

export const metadata = { title: "Refund & Cancellation Policy — RelayShift" };

const BILLING_EMAIL = "billing@relayshift.in";

export default function RefundPolicyPage() {
  return (
    <LegalPage title="Refund & Cancellation Policy">
      <p>This policy covers the RelayShift subscription that Merchants pay to {LEGAL_ENTITY_NAME} ("RelayShift",
      "we"). It forms part of our <a href="/terms" style={{ color: "var(--purple)" }}>Terms of Service</a>.</p>

      <h2>1. Pricing and billing</h2>
      <ul>
        <li>RelayShift Pro costs <strong>₹2,999 per month</strong>, billed monthly in advance.</li>
        <li>Payments are collected through Razorpay Subscriptions using a card, UPI AutoPay, or another method
          Razorpay offers at checkout. The subscription renews automatically every month until it is cancelled.</li>
      </ul>

      <h2>2. Free trial</h2>
      <ul>
        <li>Your first RelayShift subscription starts with a <strong>7-day free trial</strong>. Each business gets one
          free trial.</li>
        <li>To set up automatic payments, Razorpay takes a <strong>₹5 authorisation payment</strong> when you start the
          trial. Razorpay refunds it automatically.</li>
        <li>Your first ₹2,999 charge is made when the trial ends, unless you cancel before then.</li>
        <li>If you subscribe again later, there is no free trial: the first ₹2,999 is charged when you subscribe.</li>
      </ul>

      <h2>3. Cancelling</h2>
      <ul>
        <li>You can cancel at any time from <strong>Settings → Billing</strong> in your dashboard.</li>
        <li>If you cancel during the free trial, you are not charged, and you keep access until the trial ends.</li>
        <li>If you cancel a paid subscription, no further payments are taken. You keep access until the end of the
          month you have already paid for.</li>
        <li>A cancellation cannot be undone. You can subscribe again after your access ends.</li>
      </ul>

      <h2>4. Refunds</h2>
      <p>Subscription fees are <strong>non-refundable once a billing month has started</strong>, including for partial
      months and unused features. We refund a charge in full if:</p>
      <ul>
        <li>you were charged more than once for the same billing month;</li>
        <li>you were charged after cancelling; or</li>
        <li>you were charged because of an error on our side.</li>
      </ul>
      <p>To request a refund, email <a href={`mailto:${BILLING_EMAIL}`} style={{ color: "var(--purple)" }}>{BILLING_EMAIL}</a> within
      30 days of the charge, with your business name, the date of the charge, and the Razorpay payment ID if you have
      it. Approved refunds are made to the original payment method through Razorpay. We aim to start them within 7
      working days; your bank may take a further 5–7 working days to show the refund.</p>

      <h2>5. Failed payments</h2>
      <p>If a payment fails, Razorpay retries it automatically. If it still cannot be collected, paid features such as
      AI auto-replies stop until the subscription is paid again. You can still sign in to your dashboard.</p>

      <h2>6. Payments from your customers</h2>
      <p>This policy does not cover payments your own customers make to you through RelayShift. Those go to your
      Razorpay account, and you handle any refunds to your customers under your own policy.</p>

      <h2>7. Contact</h2>
      <p>For billing questions, email <a href={`mailto:${BILLING_EMAIL}`} style={{ color: "var(--purple)" }}>{BILLING_EMAIL}</a>.</p>
    </LegalPage>
  );
}
