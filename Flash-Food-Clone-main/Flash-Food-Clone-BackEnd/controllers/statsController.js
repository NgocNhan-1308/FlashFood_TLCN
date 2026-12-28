import foodModel from "../models/foodModel.js";
import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";

// get dashboard statistics
export const getStatistics = async (req, res) => {
  try {
    // Count total products
    const totalProducts = await foodModel.countDocuments();

    // Count total orders
    const totalOrders = await orderModel.countDocuments();

    // Count total users
    const totalUsers = await userModel.countDocuments();

    // Get recent orders (last 5)
    const recentOrders = await orderModel
      .find({})
      .sort({ date: -1 })
      .limit(5)
      .select("userId amount status date");

    res.json({
      success: true,
      stats: {
        totalProducts,
        totalOrders,
        totalUsers,
        recentOrders,
      },
    });
  } catch (error) {
    console.error("Error fetching statistics:", error);
    res.json({ success: false, message: "Error fetching statistics" });
  }
};

export const getTopSellingProducts = async (req, res) => {
  try {
    const products = await orderModel.aggregate([
      {
        $match: {
          status: {
            $nin: [
              "cancelled",
              "payment_failed",
              "payment_canceled",
              "refunded",
            ],
          },
        },
      },
      { $unwind: "$items" },
      {
        $group: {
          _id: { $ifNull: ["$items.foodId", "$items.name"] },
          name: { $first: "$items.name" },
          image: { $first: "$items.image" },
          quantity: { $sum: { $ifNull: ["$items.quantity", 0] } },
          revenue: {
            $sum: {
              $multiply: [
                { $ifNull: ["$items.price", 0] },
                { $ifNull: ["$items.quantity", 0] },
              ],
            },
          },
        },
      },
      { $sort: { quantity: -1, revenue: -1, name: 1 } },
      { $limit: 5 },
      {
        $project: {
          _id: 0,
          id: "$_id",
          name: 1,
          image: 1,
          quantity: 1,
          revenue: 1,
        },
      },
    ]);

    res.json({ success: true, products });
  } catch (error) {
    console.error("Error fetching top selling products:", error);
    res.status(500).json({
      success: false,
      message: "Không thể tải danh sách món bán chạy",
    });
  }
};
