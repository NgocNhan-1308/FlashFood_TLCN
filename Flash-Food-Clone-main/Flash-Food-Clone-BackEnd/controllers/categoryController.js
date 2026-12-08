import mongoose from "mongoose";
import categoryModel from "../models/categoryModel.js";
import foodModel from "../models/foodModel.js";

const addCategory = async (req, res) => {
  try {
    const name = req.body.name?.trim();
    const description = req.body.description?.trim() || "";

    if (!name) {
      return res.status(400).json({ success: false, message: "Category name is required" });
    }

    const exists = await categoryModel.findOne({ name });
    if (exists) {
      return res.status(409).json({ success: false, message: "Category already exists" });
    }

    const category = new categoryModel({
      name,
      description,
      image: req.file?.filename || "",
      managedBy: req.userId,
    });

    await category.save();
    res.json({ success: true, message: "Category added", category });
  } catch (error) {
    console.error("Error adding category:", error);
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Category already exists" });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }
    res.status(500).json({ success: false, message: "Error adding category" });
  }
};

const listCategories = async (req, res) => {
  try {
    const categories = await categoryModel.find({}).sort({ name: 1 });
    res.json({ success: true, categories });
  } catch (error) {
    console.error("Error fetching categories:", error);
    res.status(500).json({ success: false, message: "Error fetching categories" });
  }
};

const updateCategory = async (req, res) => {
  try {
    const { id } = req.body;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid category ID" });
    }

    const category = await categoryModel.findById(id);
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found" });
    }

    if (req.body.name !== undefined) {
      const name = req.body.name.trim();
      if (!name) {
        return res.status(400).json({ success: false, message: "Category name is required" });
      }
      const exists = await categoryModel.findOne({ name, _id: { $ne: id } });
      if (exists) {
        return res.status(409).json({ success: false, message: "Category already exists" });
      }
      category.name = name;
    }
    if (req.body.description !== undefined) {
      category.description = req.body.description.trim();
    }
    if (req.file) {
      category.image = req.file.filename;
    }

    await category.save();
    res.json({ success: true, message: "Category updated", category });
  } catch (error) {
    console.error("Error updating category:", error);
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Category already exists" });
    }
    if (error.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }
    res.status(500).json({ success: false, message: "Error updating category" });
  }
};

const removeCategory = async (req, res) => {
  try {
    const { id } = req.body;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid category ID" });
    }

    const category = await categoryModel.findById(id);
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found" });
    }
    const hasFoods = await foodModel.exists({ category: id });
    if (hasFoods) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete a category that still has food items",
      });
    }

    await category.deleteOne();
    res.json({ success: true, message: "Category removed" });
  } catch (error) {
    console.error("Error removing category:", error);
    res.status(500).json({ success: false, message: "Error removing category" });
  }
};

export { addCategory, listCategories, updateCategory, removeCategory };
