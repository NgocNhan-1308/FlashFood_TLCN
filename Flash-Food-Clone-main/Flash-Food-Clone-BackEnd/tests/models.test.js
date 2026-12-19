import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import orderModel from "../models/orderModel.js";
import reviewModel from "../models/reviewModel.js";
import promoModel from "../models/promoModel.js";

const objectId = () => new mongoose.Types.ObjectId();

const validOrder = (overrides = {}) =>
  new orderModel({
    userId: objectId(),
    items: [
      {
        foodId: objectId(),
        name: "Pho",
        price: 50000,
        quantity: 2,
      },
    ],
    amount: 100000,
    address: {
      firstName: "Test",
      email: "test@example.com",
      phone: "0900000000",
      address: "Test address",
    },
    ...overrides,
  });

test("order schema accepts a valid order and applies defaults", () => {
  const order = validOrder();

  assert.equal(order.validateSync(), undefined);
  assert.equal(order.status, "pending");
  assert.equal(order.paymentMethod, "cod");
  assert.equal(order.paymentStatus, "pending");
  assert.equal(order.items[0].totalPrice, 100000);
});

test("order schema rejects an empty item list", () => {
  const order = validOrder({ items: [] });
  const error = order.validateSync();

  assert.ok(error);
  assert.ok(error.errors.items);
});

test("order schema rejects invalid amount, status, and payment method", () => {
  const order = validOrder({
    amount: -1,
    status: "unknown",
    paymentMethod: "cash-app",
  });
  const error = order.validateSync();

  assert.ok(error);
  assert.ok(error.errors.amount);
  assert.ok(error.errors.status);
  assert.ok(error.errors.paymentMethod);
});

test("order schema rejects a quantity below one", () => {
  const order = validOrder({
    items: [
      {
        foodId: objectId(),
        name: "Pho",
        price: 50000,
        quantity: 0,
      },
    ],
  });

  assert.ok(order.validateSync()?.errors["items.0.quantity"]);
});

test("order virtuals calculate item count, paid state, and cancellability", () => {
  const order = validOrder();
  assert.equal(order.totalItems, 2);
  assert.equal(order.isPaid, false);
  assert.equal(order.isCancellable, true);

  order.status = "delivered";
  assert.equal(order.isCancellable, false);

  order.status = "confirmed";
  order.paymentStatus = "paid";
  assert.equal(order.isPaid, true);
  assert.equal(order.isCancellable, false);
});

test("markAsPaid updates payment and order fields", async () => {
  const order = validOrder();
  order.save = async function () {
    return this;
  };

  const saved = await order.markAsPaid("txn-1", "momo");

  assert.equal(saved.paymentStatus, "paid");
  assert.equal(saved.status, "confirmed");
  assert.equal(saved.transactionId, "txn-1");
  assert.equal(saved.paymentMethod, "momo");
  assert.ok(saved.paidAt instanceof Date);
});

test("markAsFailed records the failure state and reason", async () => {
  const order = validOrder();
  order.save = async function () {
    return this;
  };

  const saved = await order.markAsFailed("Declined", "PAYMENT_DECLINED");

  assert.equal(saved.paymentStatus, "failed");
  assert.equal(saved.status, "payment_failed");
  assert.equal(saved.failureReason, "Declined");
  assert.equal(saved.failureCode, "PAYMENT_DECLINED");
});

test("cancel changes an eligible unpaid order to cancelled", async () => {
  const order = validOrder();
  order.save = async function () {
    return this;
  };

  const saved = await order.cancel("Customer request");

  assert.equal(saved.status, "cancelled");
  assert.equal(saved.paymentStatus, "canceled");
  assert.equal(saved.cancelReason, "Customer request");
  assert.equal(saved.cancelledBy, "user");
  assert.ok(saved.cancelledAt instanceof Date);
});

test("cancel rejects an order that is not cancellable", async () => {
  const order = validOrder({ status: "delivered" });
  order.save = async function () {
    return this;
  };

  await assert.rejects(
    order.cancel("Customer request"),
    /không thể hủy/,
  );
});

test("review schema accepts a valid review and rejects invalid ratings", () => {
  const review = new reviewModel({
    userId: objectId(),
    foodId: objectId(),
    rating: 5,
    comment: "Rất ngon",
  });

  assert.equal(review.validateSync(), undefined);
  assert.equal(review.isVisible, true);

  review.rating = 6;
  assert.ok(review.validateSync()?.errors.rating);
});

test("review schema enforces a non-empty comment within its maximum length", () => {
  const review = new reviewModel({
    userId: objectId(),
    foodId: objectId(),
    rating: 4,
    comment: "x".repeat(501),
  });

  assert.ok(review.validateSync()?.errors.comment);
});

test("promo schema applies defaults and rejects discount outside one to one hundred", () => {
  const promo = new promoModel({
    code: "flash10",
    discountPercent: 10,
    expiresAt: new Date("2030-01-01T00:00:00.000Z"),
  });

  assert.equal(promo.validateSync(), undefined);
  assert.equal(promo.code, "FLASH10");
  assert.equal(promo.maxUses, 100);
  assert.equal(promo.usedCount, 0);

  promo.discountPercent = 101;
  assert.ok(promo.validateSync()?.errors.discountPercent);
});
