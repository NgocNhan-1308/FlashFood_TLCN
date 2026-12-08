import express from "express";
import {
  createPaymentIntent,
  confirmPayment,
  handlePaymentSuccess,
  getPaymentMethods,
  checkStripeConfigStatus,
} from "../controllers/paymentController.js";
import {
  createMomoPayment,
  momoCallback,
  momoIpnHandler,
  checkMomoStatus,
  getMomoTransactionInfo,
} from "../controllers/momoController.js";
import {
  checkVnPayStatus,
  checkZaloPayStatus,
  createVnPayPayment,
  createZaloPayPayment,
  vnPayIpn,
  vnPayReturn,
  zaloPayCallback,
} from "../controllers/alternativePaymentController.js";
import { authMiddleware } from "../middleware/auth.js";

const paymentRouter = express.Router();

// ========== STRIPE ==========
paymentRouter.post("/create-intent", authMiddleware, createPaymentIntent);
paymentRouter.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  confirmPayment,
);
paymentRouter.post("/success", authMiddleware, handlePaymentSuccess);
paymentRouter.get("/methods", authMiddleware, getPaymentMethods);
paymentRouter.get("/config-status", authMiddleware, checkStripeConfigStatus);

// ========== MOMO ==========
// Tạo thanh toán MoMo
paymentRouter.post("/momo/create", authMiddleware, createMomoPayment);

// Callback (MoMo redirect về sau thanh toán)
paymentRouter.get("/momo/callback", momoCallback);

// IPN Webhook (MoMo gọi về sau khi quét QR)
paymentRouter.post("/momo/ipn", express.json(), momoIpnHandler);

// Kiểm tra trạng thái
paymentRouter.get("/momo/status/:orderId", authMiddleware, checkMomoStatus);
paymentRouter.post("/momo/status", authMiddleware, checkMomoStatus);

// Lấy thông tin giao dịch
paymentRouter.get(
  "/momo/transaction/:orderId",
  authMiddleware,
  getMomoTransactionInfo,
);

// ========== ZALOPAY SANDBOX ==========
paymentRouter.post("/zalopay/create", authMiddleware, createZaloPayPayment);
paymentRouter.get("/zalopay/status/:orderId", authMiddleware, checkZaloPayStatus);
paymentRouter.post("/zalopay/callback", express.json(), zaloPayCallback);

// ========== VNPAY SANDBOX ==========
paymentRouter.post("/vnpay/create", authMiddleware, createVnPayPayment);
paymentRouter.get("/vnpay/status/:orderId", authMiddleware, checkVnPayStatus);
paymentRouter.get("/vnpay/return", vnPayReturn);
paymentRouter.get("/vnpay/ipn", vnPayIpn);
paymentRouter.post("/vnpay/ipn", vnPayIpn);

// Test route
paymentRouter.get("/momo/test", (req, res) => {
  res.json({
    success: true,
    message: "MoMo payment routes are working!",
    endpoints: {
      create: "POST /api/payment/momo/create",
      callback: "GET /api/payment/momo/callback",
      ipn: "POST /api/payment/momo/ipn",
      status: "GET /api/payment/momo/status/:orderId",
    },
  });
});

export default paymentRouter;
