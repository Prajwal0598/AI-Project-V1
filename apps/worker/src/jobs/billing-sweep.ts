import { prisma } from "../prisma";

/**
 * Daily billing maintenance sweep — the Relay-side counterpart to the Razorpay webhook:
 * 1. A cancelled subscription's paid period has ended — mark it CANCELLED. Razorpay itself was already told at
 *    cancel time (SubscriptionService.cancel), and its subscription.cancelled webhook usually gets here first; this
 *    covers subscriptions with no Razorpay subscription behind them and any missed webhook. No Razorpay call is
 *    made here, so the worker needs no Razorpay credentials.
 * 2. A trial's end date passed with no webhook ever confirming activation (e.g. the merchant never completed
 *    card authorisation) — expire it rather than leaving paid-feature access open indefinitely.
 */
export async function processBillingSweep() {
  const now = new Date();

  const cancelled = await prisma.subscription.updateMany({
    where: { cancelAtPeriodEnd: true, currentPeriodEnd: { lte: now }, status: { not: "CANCELLED" } },
    data: { status: "CANCELLED", cancelledAt: now },
  });

  const staleTrials = await prisma.subscription.updateMany({
    where: { status: "TRIAL", trialEnd: { lt: now } },
    data: { status: "EXPIRED" },
  });

  return { cancelled: cancelled.count, expiredTrials: staleTrials.count };
}
