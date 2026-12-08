import crypto from "node:crypto";
import axios from "axios";
import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";

const zaloPay = {
  appId: process.env.ZALOPAY_APP_ID,
  key1: process.env.ZALOPAY_KEY1,
  key2: process.env.ZALOPAY_KEY2,
  createUrl:
    process.env.ZALOPAY_CREATE_URL ||
    "https://sb-openapi.zalopay.vn/v2/create",
  queryUrl:
    process.env.ZALOPAY_QUERY_URL ||
    "https://sb-openapi.zalopay.vn/v2/query",
};

const vnPay = {
  tmnCode: process.env.VNPAY_TMN_CODE,
  hashSecret: process.env.VNPAY_HASH_SECRET,
  paymentUrl:
    process.env.VNPAY_PAYMENT_URL ||
    "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
  returnUrl:
    process.env.VNPAY_RETURN_URL ||
    "http://localhost:4000/api/payment/vnpay/return",
};

const frontendUrl = (
  process.env.FRONTEND_URL || "http://localhost:5173"
).replace(/\/+$/, "");

const isZaloPayConfigured = () =>
  Boolean(
    Number.isSafeInteger(Number(zaloPay.appId)) &&
      Number(zaloPay.appId) > 0 &&
      zaloPay.key1 &&
      zaloPay.key2,
  );
const isVnPayConfigured = () => Boolean(vnPay.tmnCode && vnPay.hashSecret);
const hmac = (algorithm, value, key) =>
  crypto.createHmac(algorithm, key).update(value).digest("hex");

const safeEqualHex = (value, expected) => {
  if (!/^[\da-f]+$/i.test(value) || !/^[\da-f]+$/i.test(expected)) {
    return false;
  }
  const actualBuffer = Buffer.from(value, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return (
    actualBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(actualBuffer, expectedBuffer)
  );
};

const markOrderPaid = async (order, transactionId) => {
  if (order.paymentStatus !== "paid") {
    order.paymentStatus = "paid";
    order.status = "confirmed";
    order.transactionId = String(transactionId);
    order.paidAt = new Date();
    await order.save();
  }

  if (order.userId) {
    try {
      await userModel.findByIdAndUpdate(order.userId, { cartData: {} });
    } catch (error) {
      console.error("Could not clear cart after verified payment:", error);
    }
  }
  return order;
};

const createZaloPayTransactionId = (orderId) => {
  const dateParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(new Date());
  const part = (type) => dateParts.find((entry) => entry.type === type).value;
  const date = `${part("year")}${part("month")}${part("day")}`;
  return `${date}_${orderId.slice(-12)}_${crypto.randomBytes(3).toString("hex")}`;
};

const ensureOwnedOrder = async (orderId, userId, res) => {
  if (!orderId || !/^[\da-f]{24}$/i.test(orderId)) {
    res
      .status(400)
      .json({ success: false, message: "Mã đơn hàng không hợp lệ." });
    return null;
  }
  const order = await orderModel.findById(orderId);
  if (!order) {
    res.status(404).json({ success: false, message: "Không tìm thấy đơn hàng." });
    return null;
  }
  if (String(order.userId) !== String(userId)) {
    res.status(403).json({
      success: false,
      message: "Bạn không có quyền thanh toán đơn hàng này.",
    });
    return null;
  }
  if (!Number.isSafeInteger(order.amount) || order.amount <= 0) {
    res
      .status(400)
      .json({ success: false, message: "Số tiền đơn hàng không hợp lệ." });
    return null;
  }
  if (order.paymentStatus === "paid") {
    res
      .status(409)
      .json({ success: false, message: "Đơn hàng đã được thanh toán." });
    return null;
  }
  return order;
};

export const createZaloPayPayment = async (req, res) => {
  try {
    if (!isZaloPayConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "ZaloPay sandbox chưa được cấu hình. Hãy thiết lập ZALOPAY_APP_ID, ZALOPAY_KEY1 và ZALOPAY_KEY2 ở backend.",
      });
    }

    const order = await ensureOwnedOrder(req.body.orderId, req.userId, res);
    if (!order) return;

    const appTransId = createZaloPayTransactionId(String(order._id));
    const appTime = Date.now();
    const appUser = String(order.userId);
    const item = JSON.stringify(
      order.items.map((orderItem) => ({
        itemid: String(orderItem.foodId),
        itemname: orderItem.name,
        itemprice: orderItem.price,
        itemquantity: orderItem.quantity,
      })),
    );
    const embedData = JSON.stringify({
      redirecturl: `${frontendUrl}/order-status?provider=zalopay&orderId=${order._id}`,
    });
    const description = `Flash Food - Don hang ${String(order._id).slice(-12)}`;
    const appId = Number(zaloPay.appId);
    const dataToSign = `${appId}|${appTransId}|${appUser}|${order.amount}|${appTime}|${embedData}|${item}`;
    const params = {
      app_id: appId,
      app_trans_id: appTransId,
      app_user: appUser,
      app_time: appTime,
      item,
      embed_data: embedData,
      amount: order.amount,
      description,
      bank_code: "",
      callback_url:
        process.env.ZALOPAY_CALLBACK_URL ||
        "http://localhost:4000/api/payment/zalopay/callback",
      mac: hmac("sha256", dataToSign, zaloPay.key1),
    };

    order.paymentMethod = "zalopay";
    order.paymentStatus = "pending";
    order.status = "pending_payment";
    order.zalopayAppTransId = appTransId;
    await order.save();

    const formData = new URLSearchParams(
      Object.entries(params).map(([key, value]) => [key, String(value)]),
    );
    const { data } = await axios.post(zaloPay.createUrl, formData, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 20000,
    });
    if (
      Number(data?.return_code) !== 1 ||
      (!data?.qr_code && !data?.order_url)
    ) {
      return res.status(502).json({
        success: false,
        message:
          data?.return_message ||
          data?.sub_return_message ||
          "ZaloPay sandbox không trả về mã QR hoặc đường dẫn thanh toán.",
      });
    }

    return res.json({
      success: true,
      qrCode: data.qr_code || "",
      paymentUrl: data.order_url || "",
      orderId: String(order._id),
      amount: order.amount,
    });
  } catch (error) {
    console.error("ZaloPay create payment failed:", {
      message: error.response?.data?.return_message || error.message,
    });
    return res.status(error.response ? 502 : 503).json({
      success: false,
      message:
        error.response?.data?.return_message ||
        "Không thể kết nối ZaloPay sandbox. Vui lòng kiểm tra cấu hình và thử lại.",
    });
  }
};

const queryZaloPayTransaction = async (order) => {
  const appTransId = order.zalopayAppTransId;
  const appId = Number(zaloPay.appId);
  const data = `${appId}|${appTransId}|${zaloPay.key1}`;
  const formData = new URLSearchParams({
    app_id: String(appId),
    app_trans_id: appTransId,
    mac: hmac("sha256", data, zaloPay.key1),
  });
  const response = await axios.post(
    zaloPay.queryUrl,
    formData,
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 15000,
    },
  );
  const result = response.data;
  const isPaid =
    Number(result?.return_code) === 1 &&
    Number(result?.amount) === Number(order.amount) &&
    Boolean(result?.zp_trans_id);
  return { result, isPaid };
};

export const checkZaloPayStatus = async (req, res) => {
  try {
    if (!isZaloPayConfigured()) {
      return res.status(503).json({
        success: false,
        message: "ZaloPay sandbox chưa được cấu hình.",
      });
    }
    const order = await ensureOwnedOrder(req.params.orderId, req.userId, res);
    if (!order) return;

    if (order.paymentMethod !== "zalopay") {
      return res.status(400).json({
        success: false,
        message: "Đơn hàng này không sử dụng ZaloPay.",
      });
    }

    if (order.paymentStatus === "pending" && order.zalopayAppTransId) {
      const { result, isPaid } = await queryZaloPayTransaction(order);
      if (isPaid) await markOrderPaid(order, result.zp_trans_id);
    }

    return res.json({
      success: true,
      paymentStatus: order.paymentStatus,
      status: order.status,
      amount: order.amount,
    });
  } catch (error) {
    console.error("ZaloPay status check failed:", {
      message: error.response?.data?.return_message || error.message,
    });
    return res.status(error.response ? 502 : 503).json({
      success: false,
      message:
        error.response?.data?.return_message ||
        "Không thể kiểm tra trạng thái ZaloPay sandbox.",
    });
  }
};

export const zaloPayCallback = async (req, res) => {
  try {
    const { data, mac } = req.body || {};
    if (
      !isZaloPayConfigured() ||
      typeof data !== "string" ||
      typeof mac !== "string" ||
      !safeEqualHex(mac, hmac("sha256", data, zaloPay.key2))
    ) {
      return res.json({ return_code: 2, return_message: "invalid callback" });
    }

    const callback = JSON.parse(data);
    const order = await orderModel.findOne({
      zalopayAppTransId: callback.app_trans_id,
      paymentMethod: "zalopay",
    });
    if (
      order &&
      Number(callback.app_id) === Number(zaloPay.appId) &&
      Number(callback.amount) === Number(order.amount)
    ) {
      const { result, isPaid } = await queryZaloPayTransaction(order);
      if (isPaid) await markOrderPaid(order, result.zp_trans_id);
    } else {
      return res.json({ return_code: 2, return_message: "order not found" });
    }

    return res.json({ return_code: 1, return_message: "success" });
  } catch (error) {
    console.error("ZaloPay callback verification failed:", error.message);
    return res.json({
      return_code: 2,
      return_message: "callback verification failed",
    });
  }
};

const encodeVnPayValue = (value) =>
  encodeURIComponent(String(value)).replace(/%20/g, "+");

const vnPayHashData = (params) =>
  Object.keys(params)
    .filter(
      (key) =>
        key.startsWith("vnp_") &&
        key !== "vnp_SecureHash" &&
        key !== "vnp_SecureHashType",
    )
    .sort()
    .map((key) => `${encodeVnPayValue(key)}=${encodeVnPayValue(params[key])}`)
    .join("&");

const formatVnPayDate = (date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type) => parts.find((entry) => entry.type === type).value;
  return `${part("year")}${part("month")}${part("day")}${part("hour")}${part("minute")}${part("second")}`;
};

export const createVnPayPayment = async (req, res) => {
  try {
    if (!isVnPayConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "VNPAY sandbox chưa được cấu hình. Hãy thiết lập VNPAY_TMN_CODE và VNPAY_HASH_SECRET ở backend.",
      });
    }
    const order = await ensureOwnedOrder(req.body.orderId, req.userId, res);
    if (!order) return;
    if (!Number.isSafeInteger(order.amount * 100)) {
      return res.status(400).json({
        success: false,
        message: "Số tiền đơn hàng vượt quá giới hạn VNPAY.",
      });
    }
    const txnRef = `${order._id}-${Date.now()}`;
    const now = new Date();
    const params = {
      vnp_Version: "2.1.0",
      vnp_Command: "pay",
      vnp_TmnCode: vnPay.tmnCode,
      vnp_Amount: String(order.amount * 100),
      vnp_CurrCode: "VND",
      vnp_TxnRef: txnRef,
      vnp_OrderInfo: `Thanh toan don hang ${String(order._id).slice(-12)}`,
      vnp_OrderType: "other",
      vnp_Locale: "vn",
      vnp_ReturnUrl: vnPay.returnUrl,
      vnp_IpAddr: String(
        req.ip || req.socket.remoteAddress || "127.0.0.1",
      )
        .replace(/^::ffff:/, "")
        .replace(/^::1$/, "127.0.0.1"),
      vnp_CreateDate: formatVnPayDate(now),
      vnp_ExpireDate: formatVnPayDate(new Date(now.getTime() + 15 * 60 * 1000)),
    };
    const hash = hmac("sha512", vnPayHashData(params), vnPay.hashSecret);
    const query = new URLSearchParams({
      ...params,
      vnp_SecureHash: hash,
    }).toString();

    order.paymentMethod = "vnpay";
    order.paymentStatus = "pending";
    order.status = "pending_payment";
    order.vnpayTxnRef = txnRef;
    await order.save();

    return res.json({
      success: true,
      paymentUrl: `${vnPay.paymentUrl}?${query}`,
      orderId: String(order._id),
      amount: order.amount,
    });
  } catch (error) {
    console.error("VNPAY payment creation failed:", error.message);
    return res.status(503).json({
      success: false,
      message: "Không thể tạo thanh toán VNPAY sandbox. Vui lòng thử lại.",
    });
  }
};

const processVnPayNotification = async (params) => {
  if (!isVnPayConfigured()) return { responseCode: "97", order: null };
  const receivedHash = String(params.vnp_SecureHash || "");
  const expectedHash = hmac("sha512", vnPayHashData(params), vnPay.hashSecret);
  if (
    !safeEqualHex(receivedHash, expectedHash) ||
    params.vnp_TmnCode !== vnPay.tmnCode
  ) {
    return { responseCode: "97", order: null };
  }

  const order = await orderModel.findOne({
    vnpayTxnRef: params.vnp_TxnRef,
    paymentMethod: "vnpay",
  });
  if (!order) return { responseCode: "01", order: null };

  if (Number(params.vnp_Amount) !== Number(order.amount) * 100) {
    return { responseCode: "04", order };
  }

  if (
    params.vnp_ResponseCode === "00" &&
    params.vnp_TransactionStatus === "00" &&
    params.vnp_TransactionNo
  ) {
    await markOrderPaid(order, params.vnp_TransactionNo);
    return { responseCode: "00", order };
  }

  if (order.paymentStatus !== "paid") {
    order.paymentStatus = "failed";
    order.status = "payment_failed";
    order.failureCode = String(params.vnp_ResponseCode || "unknown");
    order.failureReason = "VNPAY sandbox báo giao dịch không thành công.";
    await order.save();
  }
  return { responseCode: "00", order };
};

export const vnPayIpn = async (req, res) => {
  try {
    const params = req.method === "POST" ? req.body : req.query;
    const result = await processVnPayNotification(params);
    return res.json({
      RspCode: result.responseCode,
      Message:
        result.responseCode === "00"
          ? "Confirm Success"
          : "Transaction verification failed",
    });
  } catch (error) {
    console.error("VNPAY IPN processing failed:", error.message);
    return res.status(500).json({ RspCode: "99", Message: "Unknown error" });
  }
};

export const vnPayReturn = async (req, res) => {
  let orderId = "";
  let resultCode = "1";
  try {
    const result = await processVnPayNotification(req.query);
    orderId = result.order ? String(result.order._id) : "";
    resultCode = result.responseCode === "00" ? "0" : "1";
  } catch (error) {
    console.error("VNPAY return verification failed:", error.message);
  }

  const redirect = new URL(`${frontendUrl}/order-status`);
  redirect.searchParams.set("provider", "vnpay");
  if (orderId) redirect.searchParams.set("orderId", orderId);
  redirect.searchParams.set("resultCode", resultCode);
  return res.redirect(redirect.toString());
};

export const checkVnPayStatus = async (req, res) => {
  try {
    const orderId = req.params.orderId;
    if (!/^[\da-f]{24}$/i.test(orderId || "")) {
      return res
        .status(400)
        .json({ success: false, message: "Mã đơn hàng không hợp lệ." });
    }
    const order = await orderModel.findById(orderId);
    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Không tìm thấy đơn hàng." });
    }
    if (String(order.userId) !== String(req.userId)) {
      return res.status(403).json({
        success: false,
        message: "Bạn không có quyền xem đơn hàng này.",
      });
    }
    if (order.paymentMethod !== "vnpay") {
      return res.status(400).json({
        success: false,
        message: "Đơn hàng này không sử dụng VNPAY.",
      });
    }
    return res.json({
      success: true,
      paymentStatus: order.paymentStatus,
      status: order.status,
      amount: order.amount,
    });
  } catch (error) {
    console.error("VNPAY status check failed:", error.message);
    return res.status(500).json({
      success: false,
      message: "Không thể kiểm tra trạng thái thanh toán VNPAY.",
    });
  }
};
