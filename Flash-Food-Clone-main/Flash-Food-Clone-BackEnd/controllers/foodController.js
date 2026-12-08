import mongoose from "mongoose";
import foodModel from "../models/foodModel.js";
import categoryModel from "../models/categoryModel.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import axios from "axios";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const geocodeAddress = async (address) => {
  if (!address?.trim()) return null;

  try {
    const photon = await axios.get("https://photon.komoot.io/api/", {
      params: { q: address, limit: 1, lang: "vi" },
      timeout: 10000,
    });
    const feature = photon.data?.features?.[0];
    const coordinates = feature?.geometry?.coordinates;
    if (coordinates?.length === 2) {
      return {
        longitude: Number(coordinates[0]),
        latitude: Number(coordinates[1]),
      };
    }
  } catch (error) {
    console.error("Không thể geocode địa chỉ quán:", error.message);
  }

  try {
    const nominatim = await axios.get(
      "https://nominatim.openstreetmap.org/search",
      {
        params: {
          format: "jsonv2",
          limit: 1,
          countrycodes: "vn",
          "accept-language": "vi",
          q: address,
        },
        timeout: 10000,
        headers: { "User-Agent": "Flash-Food-App/1.0" },
      },
    );
    const result = nominatim.data?.[0];
    if (result?.lat && result?.lon) {
      return {
        latitude: Number(result.lat),
        longitude: Number(result.lon),
      };
    }
  } catch (error) {
    console.error("Không thể geocode bằng Nominatim:", error.message);
  }

  return null;
};

// ========== HELPER: KIỂM TRA FILENAME AN TOÀN ==========
const isValidFilename = (filename) => {
  if (!filename || filename === "default.png") return false;
  const dangerousPatterns = ["../", "..\\", "./", ".\\", "%2e", "%2f", "%5c", "/", "\\"];
  for (const pattern of dangerousPatterns) {
    if (filename.includes(pattern)) return false;
  }
  const ext = path.extname(filename).toLowerCase();
  const allowedExts = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"];
  if (!allowedExts.includes(ext)) return false;
  return true;
};

// ========== HELPER: XÓA ẢNH AN TOÀN ==========
const deleteImageSafe = (filename) => {
  return new Promise((resolve) => {
    if (!filename || filename === "default.png") return resolve(false);
    if (!isValidFilename(filename)) return resolve(false);
    const filePath = path.join(__dirname, "../uploads", filename);
    fs.access(filePath, fs.constants.F_OK, (err) => {
      if (err) return resolve(false);
      fs.unlink(filePath, (unlinkErr) => {
        if (unlinkErr) resolve(false);
        else resolve(true);
      });
    });
  });
};

// ========== THÊM MÓN ĂN ==========
export const addFood = async (req, res) => {
  try {
    if (!req.file) return res.json({ success: false, message: "Vui lòng upload ảnh món ăn!" });
    const { name, description, address, price, category } = req.body;

    if (!name || price === undefined || price === "" || !category) {
      await deleteImageSafe(req.file.filename);
      return res.json({ success: false, message: "Vui lòng điền đầy đủ thông tin!" });
    }
    if (!mongoose.Types.ObjectId.isValid(category)) {
      await deleteImageSafe(req.file.filename);
      return res.status(400).json({ success: false, message: "Danh mục không hợp lệ!" });
    }
    if (!(await categoryModel.exists({ _id: category }))) {
      await deleteImageSafe(req.file.filename);
      return res.status(404).json({ success: false, message: "Không tìm thấy danh mục!" });
    }
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      await deleteImageSafe(req.file.filename);
      return res.status(400).json({ success: false, message: "Giá món ăn không hợp lệ!" });
    }
    const location = await geocodeAddress(address);

    // 🔥 SỬA: Không dùng .trim() cho category vì đây là ID
    const food = new foodModel({
      name: name.trim(),
      description: description?.trim() || "",
      address: address?.trim() || "",
      price: numericPrice,
      category: category, // Lưu ID
      image: req.file.filename,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
    });

    await food.save();
    res.json({ success: true, message: "Thêm món ăn thành công!", food: food });
  } catch (error) {
    if (req.file) await deleteImageSafe(req.file.filename);
    res.json({ success: false, message: error.message || "Lỗi khi thêm món ăn!" });
  }
};

// ========== DANH SÁCH MÓN ĂN ==========
export const listFood = async (req, res) => {
  try {
    // 🔥 Lấy toàn bộ món ăn và populate (nối) với bảng Category
    const foods = await foodModel.find({}).populate("category");
    res.json({ success: true, foods });
  } catch (error) {
    console.error("List food error:", error);
    res.json({ success: false, message: "Lỗi khi lấy danh sách món ăn!" });
  }
};

// ========== XÓA MÓN ĂN ==========
export const removeFood = async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) return res.json({ success: false, message: "Thiếu ID món ăn!" });
    const food = await foodModel.findById(id);
    if (!food) return res.json({ success: false, message: "Không tìm thấy món ăn!" });
    if (food.image && food.image !== "default.png") await deleteImageSafe(food.image);
    await foodModel.findByIdAndDelete(id);
    res.json({ success: true, message: "Xóa món ăn thành công!" });
  } catch (error) {
    res.json({ success: false, message: error.message || "Lỗi khi xóa món ăn!" });
  }
};

// ========== BẬT/TẮT TRẠNG THÁI ==========
export const toggleAvailability = async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) return res.json({ success: false, message: "Thiếu ID món ăn!" });
    const food = await foodModel.findById(id);
    if (!food) return res.json({ success: false, message: "Không tìm thấy món ăn!" });
    food.isAvailable = !food.isAvailable;
    await food.save();
    res.json({ success: true, message: `Đã ${food.isAvailable ? "bật" : "tắt"} món ăn`, isAvailable: food.isAvailable });
  } catch (error) {
    res.json({ success: false, message: "Lỗi khi thay đổi trạng thái!" });
  }
};

// ========== CẬP NHẬT MÓN ĂN ==========
export const updateFood = async (req, res) => {
  try {
    const { id, name, description, address, price, category } = req.body;
    if (!id) {
      if (req.file) await deleteImageSafe(req.file.filename);
      return res.json({ success: false, message: "Thiếu ID món ăn!" });
    }
    const food = await foodModel.findById(id);
    if (!food) {
      if (req.file) await deleteImageSafe(req.file.filename);
      return res.json({ success: false, message: "Không tìm thấy món ăn!" });
    }

    if (name) food.name = name.trim();
    if (description !== undefined) food.description = description.trim();
    if (address !== undefined) {
      food.address = address.trim();
      const location = await geocodeAddress(food.address);
      food.latitude = location?.latitude ?? null;
      food.longitude = location?.longitude ?? null;
    }
    if (price !== undefined && price !== "") {
      const numericPrice = Number(price);
      if (!Number.isFinite(numericPrice) || numericPrice < 0) {
        if (req.file) await deleteImageSafe(req.file.filename);
        return res.status(400).json({ success: false, message: "Giá món ăn không hợp lệ!" });
      }
      food.price = numericPrice;
    }
    // 🔥 SỬA: Không dùng .trim() cho category
    if (category) {
      if (!mongoose.Types.ObjectId.isValid(category)) {
        if (req.file) await deleteImageSafe(req.file.filename);
        return res.status(400).json({ success: false, message: "Danh mục không hợp lệ!" });
      }
      if (!(await categoryModel.exists({ _id: category }))) {
        if (req.file) await deleteImageSafe(req.file.filename);
        return res.status(404).json({ success: false, message: "Không tìm thấy danh mục!" });
      }
      food.category = category;
    }

    if (req.file) {
      if (food.image && food.image !== "default.png") await deleteImageSafe(food.image);
      food.image = req.file.filename;
    }

    await food.save();
    res.json({ success: true, message: "Cập nhật món ăn thành công!", food: food });
  } catch (error) {
    if (req.file) await deleteImageSafe(req.file.filename);
    res.json({ success: false, message: error.message || "Lỗi khi cập nhật món ăn!" });
  }
};

// ========== LẤY MÓN ĂN THEO ID ==========
export const getFoodById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.json({ success: false, message: "Thiếu ID món ăn!" });
    const food = await foodModel.findById(id).populate("category");
    if (!food) return res.json({ success: false, message: "Không tìm thấy món ăn!" });
    res.json({ success: true, food });
  } catch (error) {
    res.json({ success: false, message: "Lỗi khi lấy thông tin!" });
  }
};

// ========== LẤY MÓN ĂN THEO DANH MỤC ==========
export const getFoodByCategory = async (req, res) => {
  try {
    const { category } = req.params;
    if (!category) return res.json({ success: false, message: "Thiếu danh mục!" });
    const foods = await foodModel.find({ category }).populate("category");
    res.json({ success: true, count: foods.length, foods });
  } catch (error) {
    res.json({ success: false, message: "Lỗi khi lấy món ăn theo danh mục!" });
  }
};