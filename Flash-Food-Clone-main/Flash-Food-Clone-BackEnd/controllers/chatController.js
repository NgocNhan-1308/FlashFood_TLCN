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

const hasCoordinates = (location) =>
  location?.latitude !== null &&
  location?.latitude !== undefined &&
  location?.longitude !== null &&
  location?.longitude !== undefined &&
  Number.isFinite(Number(location.latitude)) &&
  Number.isFinite(Number(location.longitude)) &&
  Math.abs(Number(location.latitude)) <= 90 &&
  Math.abs(Number(location.longitude)) <= 180;

export const isNearbySearch = (message) =>
  /\b(gan toi|gan nhat|quanh toi|xung quanh|near me|nearest)\b/.test(
    normalizeFoodText(message),
  );

const calculateDistanceKm = (first, second) => {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = toRadians(second.latitude - first.latitude);
  const longitudeDifference = toRadians(second.longitude - first.longitude);
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(toRadians(first.latitude)) *
      Math.cos(toRadians(second.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

export const getNearbyFoodRecommendations = (foods, userLocation) => {
  const rankedFoods = foods
    .filter(
      (food) =>
        food.latitude !== null &&
        food.latitude !== undefined &&
        food.longitude !== null &&
        food.longitude !== undefined &&
        Number.isFinite(Number(food.latitude)) &&
        Number.isFinite(Number(food.longitude)) &&
        Math.abs(Number(food.latitude)) <= 90 &&
        Math.abs(Number(food.longitude)) <= 180,
    )
    .map((food) => ({
      food,
      distanceKm: calculateDistanceKm(userLocation, {
        latitude: Number(food.latitude),
        longitude: Number(food.longitude),
      }),
    }))
    .sort(
      (first, second) =>
        first.distanceKm - second.distanceKm ||
        (Number(second.food.rating) || 0) -
          (Number(first.food.rating) || 0),
    );

  const seenLocations = new Set();
  return rankedFoods
    .filter(({ food }) => {
      const locationKey = `${Number(food.latitude).toFixed(5)},${Number(food.longitude).toFixed(5)}`;
      if (seenLocations.has(locationKey)) return false;
      seenLocations.add(locationKey);
      return true;
    })
    .slice(0, 4)
    .map(({ food, distanceKm }) => ({
      id: String(food._id),
      name: food.name,
      price: food.price,
      image: food.image,
      address: food.address,
      distanceKm: Number(distanceKm.toFixed(1)),
    }));
};

export const parsePriceFilter = (message) => {
  const text = normalizeFoodText(message);
  const amountMatch = text.match(
    /(\d[\d.,]*)(?:\s*(k|nghin|ngan|trieu|m)\b)?/,
  );
  if (!amountMatch) return null;

  const amount = Number(amountMatch[1].replace(/[.,]/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const multiplier =
    amountMatch[2] === "k" ||
    amountMatch[2] === "nghin" ||
    amountMatch[2] === "ngan"
      ? 1000
      : amountMatch[2] === "trieu" || amountMatch[2] === "m"
        ? 1000000
        : 1;
  const value = amount * multiplier;
  const maxMatch = text.match(
    /\b(duoi|nho hon|toi da|khong qua|under|below|at most)\b/,
  );
  const minMatch = text.match(
    /\b(tren|lon hon|toi thieu|it nhat|over|above|at least)\b|\btu\s+(?=\d)/,
  );

  if (maxMatch) {
    const inclusive = /toi da|khong qua|at most/.test(maxMatch[0]);
    return { operator: inclusive ? "$lte" : "$lt", value };
  }
  if (minMatch) {
    const inclusive = /tu|toi thieu|it nhat|at least/.test(minMatch[0]);
    return { operator: inclusive ? "$gte" : "$gt", value };
  }
  return null;
};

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

export const getFoodRecommendations = (message, foods, priceFilter = null) => {
  if (priceFilter) {
    const matchesPrice = {
      $lt: (price) => price < priceFilter.value,
      $lte: (price) => price <= priceFilter.value,
      $gt: (price) => price > priceFilter.value,
      $gte: (price) => price >= priceFilter.value,
    }[priceFilter.operator];

    return foods
      .filter((food) => matchesPrice(Number(food.price)))
      .slice(0, 4)
      .map((food) => ({
        id: String(food._id),
        name: food.name,
        price: food.price,
        image: food.image,
      }));
  }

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

const buildLocalAnswer = (
  message,
  orders,
  recommendations,
  priceFilter,
  nearbySearch,
  user,
) => {
  const text = message.toLowerCase();

  if (nearbySearch) {
    if (!user) {
      return "Bạn hãy đăng nhập để mình tìm quán dựa trên địa chỉ mặc định trong hồ sơ nhé.";
    }
    if (
      !hasCoordinates(user)
    ) {
      return "Hồ sơ của bạn chưa có tọa độ địa chỉ mặc định. Hãy cập nhật địa chỉ và chọn vị trí trên bản đồ trong trang Hồ sơ, rồi thử lại nhé.";
    }
    return recommendations.length
      ? "Dựa trên địa chỉ mặc định của bạn, đây là các quán gần nhất:"
      : "Mình chưa tìm thấy quán nào có vị trí đã cập nhật. Bạn thử lại sau nhé.";
  }

  if (priceFilter) {
    if (recommendations.length > 0) {
      const comparison =
        priceFilter.operator === "$lt"
          ? "dưới"
          : priceFilter.operator === "$lte"
            ? "tối đa"
            : priceFilter.operator === "$gt"
              ? "trên"
              : "từ";
      return `Mình đã lọc các món ${comparison} ${formatPrice(priceFilter.value)} phù hợp với bạn:`;
    }
    return `Mình chưa tìm thấy món nào phù hợp với mức giá ${formatPrice(priceFilter.value)}. Bạn thử điều chỉnh mức giá nhé.`;
  }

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

    const priceFilter = parsePriceFilter(message);
    const nearbySearch = isNearbySearch(message);
    const userId = getOptionalUserId(req);
    let orders = [];
    let user = null;
    if (userId) {
      [orders, user] = await Promise.all([
        orderModel.find({ userId }).sort({ date: -1 }).limit(3).lean(),
        userModel
          .findById(userId)
          .select("name address latitude longitude")
          .lean(),
      ]);
    }

    const foodQuery = {
      isAvailable: { $ne: false },
      ...(priceFilter
        ? { price: { [priceFilter.operator]: priceFilter.value } }
        : {}),
      ...(nearbySearch
        ? {
            latitude: { $type: "number" },
            longitude: { $type: "number" },
          }
        : {}),
    };
    let foodsQuery = foodModel.find(foodQuery);
    if (nearbySearch) {
      if (hasCoordinates(user)) {
        foodsQuery = foodsQuery.sort({ rating: -1 });
      }
    } else {
      foodsQuery = priceFilter
        ? foodsQuery.sort({ price: 1 }).limit(30)
        : foodsQuery.sort({ rating: -1 }).limit(30);
    }
    const foods =
      nearbySearch && !hasCoordinates(user)
        ? []
        : await foodsQuery.populate("category").lean();
    const userLocation = hasCoordinates(user)
      ? {
          latitude: Number(user.latitude),
          longitude: Number(user.longitude),
        }
      : null;
    const recommendations = nearbySearch
      ? userLocation
        ? getNearbyFoodRecommendations(foods, userLocation)
        : []
      : getFoodRecommendations(message, foods, priceFilter);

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
    if (apiUrl && !priceFilter && !nearbySearch) {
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
      reply: buildLocalAnswer(
        message,
        orders,
        recommendations,
        priceFilter,
        nearbySearch,
        user,
      ),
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
