import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { SubscriptionService } from "./subscription.service";
import type { PrismaService } from "../../database/prisma.service";
import type { RazorpayBillingProvider } from "./razorpay-billing.provider";

describe("SubscriptionService", () => {
  let prisma: any;
  let razorpay: { createPlan: jest.Mock; createSubscription: jest.Mock; cancelSubscription: jest.Mock; getPublicKeyId: jest.Mock };
  let subscriptions: SubscriptionService;

  const plan = { id: "plan_row_1", code: "RELAY_PRO", name: "Relay Pro", amount: 299900, currency: "INR", billingInterval: "monthly", trialDays: 7, razorpayPlanId: "plan_rzp_1", isActive: true };

  beforeEach(() => {
    prisma = {
      subscriptionPlan: { upsert: jest.fn(), findFirst: jest.fn().mockResolvedValue(plan), findUniqueOrThrow: jest.fn().mockResolvedValue(plan), update: jest.fn(), findMany: jest.fn().mockResolvedValue([plan]) },
      subscription: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
      billingEvent: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    };
    razorpay = {
      createPlan: jest.fn().mockResolvedValue("plan_rzp_1"),
      createSubscription: jest.fn().mockResolvedValue({ id: "sub_rzp_1", shortUrl: null }),
      cancelSubscription: jest.fn(),
      getPublicKeyId: jest.fn().mockReturnValue("rzp_test_key"),
    };
    subscriptions = new SubscriptionService(prisma as unknown as PrismaService, razorpay as unknown as RazorpayBillingProvider);
  });

  describe("onModuleInit", () => {
    it("idempotently upserts the default plan without overwriting an operator's manual edits", async () => {
      await subscriptions.onModuleInit();
      expect(prisma.subscriptionPlan.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { code: "RELAY_PRO" },
        update: {},
      }));
    });
  });

  describe("checkout", () => {
    it("creates a fresh Razorpay subscription with a trial start_at when none exists yet", async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);

      const result = await subscriptions.checkout("biz1");

      expect(razorpay.createSubscription).toHaveBeenCalledWith(expect.objectContaining({ razorpayPlanId: "plan_rzp_1", businessId: "biz1" }));
      expect(razorpay.createSubscription.mock.calls[0][0].startAt).toBeInstanceOf(Date);
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
        create: expect.objectContaining({ status: "TRIAL", providerSubscriptionId: "sub_rzp_1" }),
      }));
      expect(result).toEqual({ subscriptionId: "sub_rzp_1", razorpayKeyId: "rzp_test_key" });
    });

    it("never creates a second overlapping subscription while one is already live", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "TRIAL", providerSubscriptionId: "sub_existing", planId: "plan_row_1", cancelAtPeriodEnd: false });

      const result = await subscriptions.checkout("biz1");

      expect(razorpay.createSubscription).not.toHaveBeenCalled();
      expect(result).toEqual({ subscriptionId: "sub_existing", razorpayKeyId: "rzp_test_key" });
    });

    it("creates a new subscription instead of reopening one made on an older plan (e.g. under test keys)", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", providerSubscriptionId: "sub_test_mode", planId: "plan_row_old", cancelAtPeriodEnd: false });

      const result = await subscriptions.checkout("biz1");

      expect(razorpay.createSubscription).toHaveBeenCalled();
      expect(result.subscriptionId).toBe("sub_rzp_1");
    });

    it("refuses checkout while a cancellation is scheduled on the current subscription", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", providerSubscriptionId: "sub_existing", planId: "plan_row_1", cancelAtPeriodEnd: true });

      await expect(subscriptions.checkout("biz1")).rejects.toThrow(ConflictException);
      expect(razorpay.createSubscription).not.toHaveBeenCalled();
    });

    it("lazily creates the Razorpay Plan only once, persisting razorpayPlanId", async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.subscriptionPlan.findFirst.mockResolvedValue({ ...plan, razorpayPlanId: null });
      prisma.subscriptionPlan.findUniqueOrThrow.mockResolvedValue({ ...plan, razorpayPlanId: null });

      await subscriptions.checkout("biz1");

      expect(razorpay.createPlan).toHaveBeenCalledWith({ name: "Relay Pro", amount: 299900, currency: "INR", billingInterval: "monthly" });
      expect(prisma.subscriptionPlan.update).toHaveBeenCalledWith({ where: { id: "plan_row_1" }, data: { razorpayPlanId: "plan_rzp_1" } });
    });

    it("allows checkout again once a previous subscription has fully ended (CANCELLED, no longer live)", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "CANCELLED", providerSubscriptionId: "sub_old" });
      await subscriptions.checkout("biz1");
      expect(razorpay.createSubscription).toHaveBeenCalled();
    });

    it("gives no second trial: a business that already had one is charged at checkout and has no access until the webhook confirms payment", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "CANCELLED", providerSubscriptionId: "sub_old", planId: "plan_row_1", trialStart: new Date("2026-01-01"), currentPeriodEnd: new Date(Date.now() - 1000) });

      await subscriptions.checkout("biz1");

      expect(razorpay.createSubscription.mock.calls[0][0].startAt).toBeUndefined();
      const { update } = prisma.subscription.upsert.mock.calls[0][0];
      expect(update).toEqual(expect.objectContaining({ status: "EXPIRED", providerSubscriptionId: "sub_rzp_1", currentPeriodEnd: null }));
      expect(update).not.toHaveProperty("trialStart");
    });

    it("refuses checkout while a cancelled subscription's paid access is still running", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "CANCELLED", providerSubscriptionId: "sub_old", planId: "plan_row_1", currentPeriodEnd: new Date(Date.now() + 86400000) });

      await expect(subscriptions.checkout("biz1")).rejects.toThrow(ConflictException);
      expect(razorpay.createSubscription).not.toHaveBeenCalled();
    });

    it("reopens a subscription still awaiting its first payment instead of creating another", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "EXPIRED", providerSubscriptionId: "sub_pending", planId: "plan_row_1", trialStart: new Date("2026-01-01"), currentPeriodEnd: null, cancelAtPeriodEnd: false });

      const result = await subscriptions.checkout("biz1");

      expect(razorpay.createSubscription).not.toHaveBeenCalled();
      expect(result.subscriptionId).toBe("sub_pending");
    });
  });

  describe("cancel / resume", () => {
    it("cancel() tells Razorpay to stop at the end of the paid cycle for an ACTIVE subscription", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", cancelAtPeriodEnd: false, providerSubscriptionId: "sub_rzp_1" });
      await subscriptions.cancel("biz1");
      expect(razorpay.cancelSubscription).toHaveBeenCalledWith("sub_rzp_1", true);
      expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { businessId: "biz1" }, data: { cancelAtPeriodEnd: true }, include: { plan: true } });
    });

    it("cancel() cancels a trial at Razorpay immediately, before the first charge", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "TRIAL", cancelAtPeriodEnd: false, providerSubscriptionId: "sub_rzp_1" });
      await subscriptions.cancel("biz1");
      expect(razorpay.cancelSubscription).toHaveBeenCalledWith("sub_rzp_1", false);
    });

    it("cancel() changes nothing locally when Razorpay rejects the cancellation", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", cancelAtPeriodEnd: false, providerSubscriptionId: "sub_rzp_1" });
      razorpay.cancelSubscription.mockRejectedValue(new Error("Razorpay down"));
      await expect(subscriptions.cancel("biz1")).rejects.toThrow(ServiceUnavailableException);
      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });

    it("cancel() only flags a subscription that has no Razorpay subscription behind it", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", cancelAtPeriodEnd: false, providerSubscriptionId: null });
      await subscriptions.cancel("biz1");
      expect(razorpay.cancelSubscription).not.toHaveBeenCalled();
      expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { businessId: "biz1" }, data: { cancelAtPeriodEnd: true }, include: { plan: true } });
    });

    it("cancel() rejects a subscription that isn't live", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "EXPIRED", cancelAtPeriodEnd: false });
      await expect(subscriptions.cancel("biz1")).rejects.toThrow(BadRequestException);
    });

    it("cancel() rejects a cancellation that's already scheduled", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ status: "ACTIVE", cancelAtPeriodEnd: true });
      await expect(subscriptions.cancel("biz1")).rejects.toThrow(ConflictException);
    });

    it("cancel() throws NotFoundException when there's no subscription at all", async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      await expect(subscriptions.cancel("biz1")).rejects.toThrow(NotFoundException);
    });

    it("resume() clears cancelAtPeriodEnd before the period has ended", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ cancelAtPeriodEnd: true, currentPeriodEnd: new Date(Date.now() + 86400000) });
      await subscriptions.resume("biz1");
      expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { businessId: "biz1" }, data: { cancelAtPeriodEnd: false }, include: { plan: true } });
    });

    it("resume() rejects once the final period has already ended", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ cancelAtPeriodEnd: true, currentPeriodEnd: new Date(Date.now() - 1000) });
      await expect(subscriptions.resume("biz1")).rejects.toThrow(BadRequestException);
    });

    it("resume() rejects when no cancellation was ever scheduled", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ cancelAtPeriodEnd: false, currentPeriodEnd: null });
      await expect(subscriptions.resume("biz1")).rejects.toThrow(BadRequestException);
    });

    it("resume() rejects a subscription already cancelled with Razorpay, which can't be reactivated", async () => {
      prisma.subscription.findUnique.mockResolvedValue({ cancelAtPeriodEnd: true, currentPeriodEnd: new Date(Date.now() + 86400000), providerSubscriptionId: "sub_rzp_1" });
      await expect(subscriptions.resume("biz1")).rejects.toThrow(BadRequestException);
      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });
  });

  describe("history", () => {
    it("derives amount/currency/status from the raw webhook payload", async () => {
      prisma.billingEvent.findMany.mockResolvedValue([
        { id: "evt1", eventType: "subscription.charged", createdAt: new Date(), payload: { payload: { payment: { entity: { amount: 299900, currency: "INR", status: "captured" } } } } },
      ]);
      prisma.billingEvent.count.mockResolvedValue(1);

      const result = await subscriptions.history("biz1");
      expect(result.items[0]).toEqual(expect.objectContaining({ amount: 299900, currency: "INR", paymentStatus: "captured" }));
    });
  });
});
