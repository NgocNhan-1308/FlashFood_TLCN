import crypto from "crypto-js";
import axios from "axios";
import mongoose from "mongoose";
import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";

// Cấu hình MoMo Test
const config = {
  accessKey: process.env.MOMO_ACCESS_KEY,
  secretKey: process.env.MOMO_SECRET_KEY,
  partnerCode: process.env.MOMO_PARTNER_CODE,
  partnerName: process.env.MOMO_PARTNER_NAME || "Flash Food",
  storeName: process.env.MOMO_STORE_NAME || "FlashFoodStore",
  ipnUrl:
    process.env.MOMO_IPN_URL || "http://localhost:4000/api/payment/momo/ipn",
  redirectUrl:
    process.env.MOMO_REDIRECT_URL || "http://localhost:5173/order-status",
  requestType: "captureWallet",
  apiEndpoint: "https://test-payment.momo.vn/v2/gateway/api/create",
  queryEndpoint: "https://test-payment.momo.vn/v2/gateway/api/query",
};

// Kiểm tra ObjectId hợp lệ
const isValidObjectId = (id) => {
  return mongoose.Types.ObjectId.isValid(id);
};

const hasMomoConfig = () =>
  Boolean(config.accessKey && config.secretKey && config.partnerCode);

const getMomoErrorMessage = (resultCode, message) => {
  const providerMessage = String(message || "");
  const isInactiveMerchant =
    Number(resultCode) === 21 ||
    /merchant configuration|account is inactive|merchant.*inactive/i.test(
      providerMessage,
    );

  if (isInactiveMerchant) {
    return `MoMo sandbox từ chối merchant (mã ${resultCode ?? "không rõ"}): tài khoản chưa hoạt động hoặc bộ thông tin merchant không hợp lệ. Hãy cập nhật MOMO_PARTNER_CODE, MOMO_ACCESS_KEY và MOMO_SECRET_KEY thuộc cùng một tài khoản sandbox đang hoạt động, sau đó khởi động lại backend.`;
  }

  if (/access key|signature|partner.?code/i.test(providerMessage)) {
    return "Thông tin xác thực MoMo sandbox không hợp lệ. Hãy kiểm tra Partner Code, Access Key và Secret Key thuộc cùng một tài khoản sandbox.";
  }

  return providerMessage || "MoMo sandbox không thể tạo thanh toán lúc này.";
};

const markOrderAsPaid = async (orderId, result) => {
  const updatedOrder = await orderModel.findByIdAndUpdate(
    orderId,
    {
      paymentStatus: "paid",
      status: "confirmed",
      transactionId: String(result.transId),
      paidAt: new Date(),
      paymentMethod: "momo",
    },
    { new: true },
  );

  if (updatedOrder?.userId) {
    try {
      await userModel.findByIdAndUpdate(updatedOrder.userId, { cartData: {} });
    } catch (error) {
      console.error("Could not clear cart after verified MoMo payment:", error);
    }
  }

  return updatedOrder;
};

const queryMomoTransaction = async (order) => {
  const requestId = order.momoRequestId;
  const rawSignature = `accessKey=${config.accessKey}&orderId=${requestId}&partnerCode=${config.partnerCode}&requestId=${requestId}`;
  const signature = crypto.HmacSHA256(rawSignature, config.secretKey).toString();

  const response = await axios.post(
    config.queryEndpoint,
    {
      partnerCode: config.partnerCode,
      requestId,
      orderId: requestId,
      lang: "vi",
      signature,
    },
    { headers: { "Content-Type": "application/json" }, timeout: 15000 },
  );

  const result = response.data;
  const isPaid =
    Number(result?.resultCode) === 0 &&
    String(result?.orderId) === String(requestId) &&
    String(result?.requestId) === String(requestId) &&
    Number(result?.amount) === Number(order.amount) &&
    Boolean(result?.transId);

  return { result, isPaid };
};

// ========== 1. TẠO THANH TOÁN MOMO (CÓ QR CODE) ==========
export const createMomoPayment = async (req, res) => {
  try {
    const { orderId } = req.body;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "Thiếu mã đơn hàng!",
      });
    }

    if (!isValidObjectId(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Order ID không hợp lệ!",
      });
    }

    const order = await orderModel.findById(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy đơn hàng!",
      });
    }

    if (String(order.userId) !== String(req.userId)) {
      return res.status(403).json({
        success: false,
        message: "Bạn không có quyền thanh toán đơn hàng này!",
      });
    }

    if (!hasMomoConfig()) {
      return res.status(503).json({
        success: false,
        message:
          "Chưa cấu hình MoMo sandbox. Vui lòng kiểm tra MOMO_ACCESS_KEY, MOMO_SECRET_KEY và MOMO_PARTNER_CODE ở backend.",
      });
    }

    if (!Number.isSafeInteger(order.amount) || order.amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Số tiền trong đơn hàng không hợp lệ!",
      });
    }

    if (order.paymentStatus === "paid") {
      return res.status(409).json({
        success: false,
        message: "Đơn hàng này đã được thanh toán.",
      });
    }

    // Tạo requestId riêng cho MoMo
    const requestId = `${orderId}_${Date.now()}`;

    order.momoRequestId = requestId;
    order.paymentStatus = "pending";
    order.paymentMethod = "momo";
    order.status = "pending_payment";
    await order.save();

    const amount = order.amount;
    const orderInfo = `Thanh toan don hang ${orderId}`;
    const rawSignature = `accessKey=${config.accessKey}&amount=${amount}&extraData=&ipnUrl=${config.ipnUrl}&orderId=${requestId}&orderInfo=${orderInfo}&partnerCode=${config.partnerCode}&redirectUrl=${config.redirectUrl}&requestId=${requestId}&requestType=${config.requestType}`;

    const signature = crypto
      .HmacSHA256(rawSignature, config.secretKey)
      .toString();

    const requestBody = {
      partnerCode: config.partnerCode,
      partnerName: config.partnerName,
      storeId: config.storeName,
      requestId: requestId,
      amount: amount,
      orderId: requestId,
      orderInfo: orderInfo || `Thanh toán đơn hàng ${orderId}`,
      redirectUrl: config.redirectUrl,
      ipnUrl: config.ipnUrl,
      lang: "vi",
      requestType: config.requestType,
      extraData: "",
      signature: signature,
    };

    const response = await axios.post(config.apiEndpoint, requestBody, {
      headers: { "Content-Type": "application/json" },
      timeout: 30000,
    });

    if (Number(response.data?.resultCode) === 0 && response.data?.qrCodeUrl) {
      return res.json({
        success: true,
        qrCodeUrl: response.data.qrCodeUrl,
        requestId: requestId,
        orderId: orderId,
        amount,
        message: "Đã tạo mã QR MoMo sandbox",
      });
    }

    return res.status(502).json({
      success: false,
      message: getMomoErrorMessage(
        response.data?.resultCode,
        response.data?.message,
      ),
      resultCode: response.data?.resultCode,
    });
  } catch (error) {
    const resultCode = error.response?.data?.resultCode;
    const providerMessage = error.response?.data?.message;
    console.error("MoMo payment request failed:", {
      resultCode,
      message: providerMessage || error.message,
    });
    return res.status(error.response ? 502 : 503).json({
      success: false,
      message: error.response
        ? getMomoErrorMessage(resultCode, providerMessage)
        : "Không thể kết nối MoMo sandbox. Vui lòng kiểm tra kết nối mạng và thử lại.",
      resultCode,
    });
  }
};

// ========== 2. IPN WEBHOOK (MOMO GỌI VỀ SAU KHI QUÉT QR) ==========
export const momoIpnHandler = async (req, res) => {
  try {
    const requestId = String(req.body?.orderId || "");
    const originalOrderId = requestId.split("_")[0];
    if (!isValidObjectId(originalOrderId)) {
      return res.status(200).json({ message: "Received" });
    }

    const order = await orderModel.findById(originalOrderId);
    if (
      !order ||
      order.paymentMethod !== "momo" ||
      order.momoRequestId !== requestId ||
      order.paymentStatus === "paid"
    ) {
      return res.status(200).json({ message: "Received" });
    }

    const { result, isPaid } = await queryMomoTransaction(order);
    if (isPaid) {
      await markOrderAsPaid(originalOrderId, result);
    }

    return res.status(200).json({ message: "Received" });
  } catch (error) {
    console.error("❌ MoMo IPN Error:", error);
    return res.status(200).json({ message: "Received" });
  }
};

// ========== 3. CALLBACK (RETURN URL) ==========
export const momoCallback = async (req, res) => {
  try {
    const requestId = String(req.query.orderId || "");
    const originalOrderId = requestId.split("_")[0];
    let isPaid = false;

    if (isValidObjectId(originalOrderId)) {
      const order = await orderModel.findById(originalOrderId);
      if (
        order &&
        order.paymentMethod === "momo" &&
        order.momoRequestId === requestId
      ) {
        const result = await queryMomoTransaction(order);
        isPaid = result.isPaid;
        if (isPaid) {
          await markOrderAsPaid(originalOrderId, result.result);
        }
      }
    }

    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/+$/, "");
    return res.redirect(
      `${frontendUrl}/order-status?orderId=${encodeURIComponent(originalOrderId)}&resultCode=${isPaid ? "0" : "1"}`,
    );
  } catch (error) {
    console.error("Callback error:", error);
    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/+$/, "");
    return res.redirect(
      `${frontendUrl}/order-status?resultCode=1`,
    );
  }
};

// ========== 4. KIỂM TRA TRẠNG THÁI ==========
export const checkMomoStatus = async (req, res) => {
  try {
    const orderId = req.params.orderId || req.body.orderId;

    if (!orderId || !isValidObjectId(orderId)) {
      return res
        .status(400)
        .json({ success: false, message: "Order ID không hợp lệ!" });
    }

    let order = await orderModel.findById(orderId);

    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Không tìm thấy đơn hàng" });
    }

    if (String(order.userId) !== String(req.userId)) {
      return res.status(403).json({
        success: false,
        message: "Bạn không có quyền xem trạng thái đơn hàng này.",
      });
    }

    if (
      order.paymentMethod === "momo" &&
      order.paymentStatus === "pending" &&
      order.momoRequestId &&
      hasMomoConfig()
    ) {
      const { result, isPaid } = await queryMomoTransaction(order);
      if (isPaid) {
        order = await markOrderAsPaid(orderId, result);
      }
    }

    return res.json({
      success: true,
      paymentStatus: order.paymentStatus || "pending",
      status: order.status,
      transactionId: order.transactionId,
      amount: order.amount,
      paidAt: order.paidAt,
      message:
        order.paymentStatus === "paid"
          ? "Thanh toán thành công!"
          : "Đang chờ thanh toán...",
    });
  } catch (error) {
    console.error("Check status error:", error);
    return res.status(502).json({
      success: false,
      message:
        error.response?.data?.message ||
        "Không thể kiểm tra trạng thái thanh toán MoMo sandbox.",
    });
  }
};

// ========== 5. LẤY THÔNG TIN GIAO DỊCH ==========
export const getMomoTransactionInfo = async (req, res) => {
  try {
    const { orderId } = req.params;

    if (!orderId || !isValidObjectId(orderId)) {
      return res
        .status(400)
        .json({ success: false, message: "Order ID không hợp lệ!" });
    }

    const order = await orderModel.findById(orderId);

    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Không tìm thấy đơn hàng" });
    }

    if (String(order.userId) !== String(req.userId)) {
      return res.status(403).json({
        success: false,
        message: "Bạn không có quyền xem giao dịch này.",
      });
    }

    res.json({
      success: true,
      transaction: {
        orderId: order._id,
        paymentStatus: order.paymentStatus,
        transactionId: order.transactionId,
        amount: order.amount,
        paidAt: order.paidAt,
        method: order.paymentMethod,
      },
    });
  } catch (error) {
    console.error("Get transaction error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
