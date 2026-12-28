import test from "node:test";
import assert from "node:assert/strict";
import { isReviewEligibleOrderStatus } from "../controllers/reviewController.js";

test("placed orders qualify customers to review purchased food unless cancelled or failed", () => {
  assert.equal(isReviewEligibleOrderStatus("delivered"), true);
  assert.equal(isReviewEligibleOrderStatus("pending"), true);
  assert.equal(isReviewEligibleOrderStatus("pending_payment"), true);
  assert.equal(isReviewEligibleOrderStatus("confirmed"), true);
  assert.equal(isReviewEligibleOrderStatus("processing"), true);
  assert.equal(isReviewEligibleOrderStatus("shipped"), true);
  assert.equal(isReviewEligibleOrderStatus("cancelled"), false);
  assert.equal(isReviewEligibleOrderStatus("payment_failed"), false);
  assert.equal(isReviewEligibleOrderStatus("payment_canceled"), false);
  assert.equal(isReviewEligibleOrderStatus("refunded"), false);
});
