import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";

// ========== KIỂM TRA CẤU HÌNH STRIPE ==========
const isStripeConfigured = () => {
  const hasSecretKey =
    process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY !== "";

  if (!hasSecretKey) {
    console.log("⚠️ Stripe is DISABLED: STRIPE_SECRET_KEY not configured");
  }

  return hasSecretKey;
};

const stripeEnabled = isStripeConfigured();
const zaloPayEnabled = () =>
  Boolean(
    Number.isSafeInteger(Number(process.env.ZALOPAY_APP_ID)) &&
      Number(process.env.ZALOPAY_APP_ID) > 0 &&
      process.env.ZALOPAY_KEY1 &&
      process.env.ZALOPAY_KEY2,
  );
const vnpayEnabled = () =>
  Boolean(process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET);
const getAvailablePaymentMethods = () => [
  "cod",
  "momo",
  ...(zaloPayEnabled() ? ["zalopay"] : []),
  ...(vnpayEnabled() ? ["vnpay"] : []),
];

// ========== CREATE PAYMENT INTENT (DISABLED) ==========
export const createPaymentIntent = async (req, res) => {
  return res.status(503).json({
    success: false,
    message:
      "Thanh toán Stripe hiện không khả dụng. Vui lòng chọn phương thức khác đang bật.",
  });
};

// ========== WEBHOOK HANDLER (DISABLED) ==========
export const confirmPayment = async (req, res) => {
  return res.status(503).json({
    success: false,
    message: "Stripe webhook không hoạt động.",
  });
};

// ========== HANDLE PAYMENT SUCCESS (DISABLED) ==========
export const handlePaymentSuccess = async (req, res) => {
  return res.status(503).json({
    success: false,
    message: "Thanh toán Stripe không khả dụng.",
  });
};

// ========== GET PAYMENT METHODS ==========
export const getPaymentMethods = async (req, res) => {
  res.json({
    success: true,
    methods: getAvailablePaymentMethods(),
    providers: {
      zalopay: zaloPayEnabled(),
      vnpay: vnpayEnabled(),
    },
  });
};

// ========== KIỂM TRA CẤU HÌNH ==========
export const checkStripeConfigStatus = async (req, res) => {
  res.json({
    success: true,
    config: {
      isStripeConfigured: false,
      availablePaymentMethods: getAvailablePaymentMethods(),
      message: "Stripe is disabled. Use an enabled payment method.",
    },
  });
};
