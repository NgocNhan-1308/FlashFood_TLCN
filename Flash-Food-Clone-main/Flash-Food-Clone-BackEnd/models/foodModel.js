import mongoose from "mongoose";

const foodSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: { type: String, default: "" },
    address: { type: String, trim: true, default: "" },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    price: { type: Number, required: true },
    image: { type: String, required: true },
    // 🔥 SỬA DÒNG NÀY: Đổi String thành ObjectId và trỏ đến model "category"
    category: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: "category", 
      required: true 
    },
    rating: { type: Number, min: 0, max: 5, default: 0 },
    ratingCount: { type: Number, min: 0, default: 0 },
    isAvailable: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const foodModel = mongoose.models.food || mongoose.model("food", foodSchema);

export default foodModel;