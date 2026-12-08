import jwt from "jsonwebtoken";
import axios from "axios";
import foodModel from "../models/foodModel.js";
import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";

const statusLabels = {
  pending: "Chờ xác nhận",
  pending_payment: "Chờ thanh toán",
  confirmed: "Đã xác nhận",
  processing: "Đang chuẩn bị",
  shipped: "Đang giao",
  delivered: "Đã giao",
  cancelled: "Đã hủy",
  payment_failed: "Thanh toán thất bại",
  refunded: "Đã hoàn tiền",
  payment_canceled: "Thanh toán đã hủy",
};

const getOptionalUserId = (req) => {
  const token =
    req.cookies?.token ||
    req.headers.token ||
    req.headers.authorization?.split(" ")[1];
  if (!token) return null;

  try {
    return jwt.verify(token, process.env.JWT_SECRET)?.id || null;
  } catch {
    return null;
  }
};

const formatPrice = (value) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(Number(value) || 0);

const normalizeFoodText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .toLowerCase();

const tokenizeFoodText = (value) =>
  normalizeFoodText(value).match(/[a-z0-9]+/g) || [];

const foodQueryStopWords = new Set([
  "an",
  "ban",
  "co",
  "do",
  "di",
  "duoc",
  "gi",
  "goi",
  "hay",
  "hom",
  "khong",
  "la",
  "loai",
  "menu",
  "minh",
  "mon",
  "muon",
  "nao",
  "nay",
  "ngon",
  "nhat",
  "re",
  "thuc",
  "toi",
  "va",
  "voi",
  "y",
]);

const isFoodRelatedMessage = (message) => {
  const text = normalizeFoodText(message);
  return /\b(an|mon|do an|thuc don|menu|goi y|them an|doi bung)\b/.test(text);
};

const getFoodRecommendations = (message, foods) => {
  const text = normalizeFoodText(message);
  const terms = [
    ...new Set(
      text
        .match(/[a-z0-9]+/g)
        ?.filter((term) => term.length > 1 && !foodQueryStopWords.has(term)) ||
        [],
    ),
  ];

  const rankedFoods = foods
    .map((food) => {
      const name = new Set(tokenizeFoodText(food.name));
      const category = new Set(tokenizeFoodText(food.category?.name));
      const description = new Set(tokenizeFoodText(food.description));
      const score = terms.reduce((total, term) => {
        if (name.has(term)) return total + 6;
        if (category.has(term)) return total + 4;
        if (description.has(term)) return total + 1;
        return total;
      }, 0);

      return { food, score };
    })
    .filter(({ score }) => score > 0)
    .sort(
      (first, second) =>
        second.score - first.score ||
        (Number(second.food.rating) || 0) - (Number(first.food.rating) || 0),
    );

  if (!rankedFoods.length && !isFoodRelatedMessage(message)) return [];

  const suggestions = rankedFoods.length
    ? rankedFoods.slice(0, 4).map(({ food }) => food)
    : terms.length === 0
      ? foods.slice(0, 4)
      : [];

  return suggestions.map((food) => ({
    id: String(food._id),
    name: food.name,
    price: food.price,
    image: food.image,
  }));
};

const buildLocalAnswer = (message, orders, recommendations) => {
  const text = message.toLowerCase();

  if (/đơn hàng|theo dõi|tra cứu|đơn của tôi|trạng thái/.test(text)) {
    if (!orders.length) {
      return "Bạn chưa có đơn hàng nào trong tài khoản hoặc bạn chưa đăng nhập. Hãy đăng nhập để Flash Food tra cứu trạng thái đơn hàng của bạn.";
    }

    const latest = orders[0];
    const items = latest.items
      .map((item) => `${item.name} × ${item.quantity}`)
      .slice(0, 4)
      .join(", ");
    return `Đơn hàng gần nhất của bạn hiện ở trạng thái **${statusLabels[latest.status] || latest.status}**.\nMã đơn: ${latest._id}\nMón: ${items || "Không có thông tin"}\nTổng tiền: ${formatPrice(latest.amount)}`;
  }

  if (/giờ mở cửa|mấy giờ|thời gian phục vụ|làm việc/.test(text)) {
    return "Flash Food nhận đơn và hỗ trợ khách hàng 24/7. Món ăn có thể được chuẩn bị theo khung giờ và địa chỉ giao hàng bạn chọn.";
  }

  if (/giao hàng|phí ship|phí giao|bao lâu|giao bao lâu/.test(text)) {
    return "Thời gian giao hàng phụ thuộc khoảng cách và tình trạng món. Bạn có thể xem địa chỉ giao hàng và phí vận chuyển trong bước thanh toán trước khi đặt đơn.";
  }

  if (/thanh toán|trả tiền|cod|momo/.test(text)) {
    return "Hiện hệ thống hỗ trợ thanh toán COD và MoMo. Với đơn COD, bạn thanh toán khi nhận hàng.";
  }

  if (/hủy đơn|hủy món|hủy đặt/.test(text)) {
    return "Bạn có thể hủy đơn trong mục “Đơn hàng của tôi” khi đơn vẫn ở trạng thái Chờ xác nhận hoặc Chờ thanh toán.";
  }

  if (/liên hệ|hotline|số điện thoại|email hỗ trợ/.test(text)) {
    return "Bạn có thể gửi yêu cầu qua trang Liên hệ hoặc để lại thông tin trong phần hỗ trợ. Flash Food sẽ tiếp nhận và hướng dẫn bạn ngay tại chatbox.";
  }

  if (recommendations.length > 0 || isFoodRelatedMessage(message)) {
    return recommendations.length
      ? "Mình tìm thấy một vài món phù hợp với bạn:"
      : "Mình chưa tìm thấy món phù hợp với từ khóa này. Bạn thử tìm bằng tên món hoặc nguyên liệu khác nhé.";
  }

  if (/xin chào|chào|hello|hi\b/.test(text)) {
    return "Xin chào! Mình là trợ lý Flash Food. Bạn muốn tìm món, tra cứu đơn hàng hay hỏi về thanh toán và giao hàng?";
  }

  return "Mình có thể hỗ trợ tìm món ăn, xem thực đơn, tra cứu đơn hàng, thanh toán, hủy đơn và giao hàng. Bạn vui lòng mô tả yêu cầu cụ thể hơn nhé.";
};

export const chatRespond = async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();
    if (!message) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập nội dung tin nhắn.",
      });
    }
    if (message.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Tin nhắn tối đa 1000 ký tự.",
      });
    }

    const foods = await foodModel
      .find({ isAvailable: { $ne: false } })
      .populate("category")
      .sort({ rating: -1 })
      .limit(30)
      .lean();
    const recommendations = getFoodRecommendations(message, foods);

    const userId = getOptionalUserId(req);
    let orders = [];
    let user = null;
    if (userId) {
      [orders, user] = await Promise.all([
        orderModel.find({ userId }).sort({ date: -1 }).limit(3).lean(),
        userModel.findById(userId).select("name").lean(),
      ]);
    }

    const catalog = foods
      .map(
        (food) =>
          `${food.name} | ${formatPrice(food.price)} | ${
            food.category?.name || "Chưa phân loại"
          } | ${food.description || ""}`,
      )
      .join("\n");

    const orderContext = orders.length
      ? orders
          .map(
            (order) =>
              `${order._id}: ${statusLabels[order.status] || order.status}, ${formatPrice(order.amount)}, ${order.items.map((item) => `${item.name} x${item.quantity}`).join(", ")}`,
          )
          .join("\n")
      : "Người dùng chưa có đơn hàng.";

    const apiUrl = process.env.AI_API_URL;
    if (apiUrl) {
      const systemPrompt =
        "Bạn là Flash Food, trợ lý chăm sóc khách hàng của nhà hàng Flash Food tại Việt Nam. " +
        "Chỉ sử dụng dữ liệu thực đơn và đơn hàng được cung cấp. Trả lời ngắn gọn, thân thiện bằng tiếng Việt. " +
        "Không bịa thông tin, không tiết lộ dữ liệu của người khác. Nếu thiếu thông tin, hướng dẫn khách liên hệ hỗ trợ.";

      try {
        const response = await axios.post(
          apiUrl,
          {
            model: process.env.AI_MODEL || "gpt-4o-mini",
            messages: [
              {
                role: "system",
                content: `${systemPrompt}\n\nTHỰC ĐƠN:\n${catalog}\n\nĐƠN HÀNG CỦA KHÁCH (${user?.name || "Khách"}):\n${orderContext}`,
              },
              ...(Array.isArray(req.body?.history)
                ? req.body.history
                    .slice(-6)
                    .filter(
                      (item) =>
                        item &&
                        ["user", "assistant"].includes(item.role) &&
                        typeof item.content === "string",
                    )
                    .map((item) => ({
                      role: item.role,
                      content: item.content.slice(0, 500),
                    }))
                : []),
              { role: "user", content: message },
            ],
            temperature: 0.5,
            max_tokens: 300,
          },
          {
            timeout: 25000,
            headers: {
              "Content-Type": "application/json",
              ...(process.env.AI_API_KEY
                ? { Authorization: `Bearer ${process.env.AI_API_KEY}` }
                : {}),
            },
          },
        );

        const answer =
          response.data?.choices?.[0]?.message?.content ||
          response.data?.response ||
          response.data?.message;
        if (answer) {
          return res.json({
            success: true,
            reply: answer.trim(),
            recommendations,
            mode: "ai",
          });
        }
      } catch (providerError) {
        console.error("AI provider error, using local fallback:", providerError.message);
      }
    }

    return res.json({
      success: true,
      reply: buildLocalAnswer(message, orders, recommendations),
      recommendations,
      mode: "local",
    });
  } catch (error) {
    console.error("Chat assistant error:", error.message);

    return res.status(500).json({
      success: false,
      message:
        "Trợ lý AI đang tạm gián đoạn. Vui lòng thử lại sau hoặc liên hệ đội hỗ trợ.",
    });
  }
};
