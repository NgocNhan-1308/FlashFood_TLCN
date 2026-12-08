// Run in mongosh after selecting the application database, e.g. load("D:/.../assign-related-foods.mongodb.js")
const normalizeFoodName = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

const categoryRules = [
  {
    name: "Cơm tấm",
    matches: (name) =>
      name.includes("com tam") ||
      name.includes("com suon"),
  },
  {
    name: "Cơm văn phòng",
    matches: (name) =>
      name.includes("com van phong") ||
      name.includes("com binh dan") ||
      name.includes("quan com 3 ngon") ||
      name.includes("com 3 ngon") ||
      name.includes("pepper lunch") ||
      name.includes("com hai di"),
  },
];

const categories = db.getCollection("categories");
const foods = db.getCollection("foods");
const categoryIds = new Map();
const missingCategories = [];
const movedFoods = [];

for (const rule of categoryRules) {
  const normalizedName = normalizeFoodName(rule.name);
  const category = categories.find({}).toArray().find(
    (item) => normalizeFoodName(item.name) === normalizedName,
  );
  if (category) {
    categoryIds.set(rule.name, category._id);
  } else {
    missingCategories.push(rule.name);
  }
}

for (const food of foods.find({ name: { $type: "string" } }).toArray()) {
  const name = normalizeFoodName(food.name);
  const rule = categoryRules.find((candidate) => candidate.matches(name));
  if (!rule) continue;

  const categoryId = categoryIds.get(rule.name);
  if (!categoryId) continue;
  if (String(food.category) === String(categoryId)) continue;

  foods.updateOne(
    { _id: food._id },
    { $set: { category: categoryId } },
  );
  movedFoods.push({ food: food.name, assignedCategory: rule.name });
}

print(`Database: ${db.getName()}`);
print("Món đã chuyển theo tên:");
printjson(movedFoods);
print("Danh mục không tìm thấy:");
printjson(missingCategories);
print("Số món phù hợp từng danh mục:");
for (const rule of categoryRules) {
  const categoryId = categoryIds.get(rule.name);
  const count = categoryId ? foods.countDocuments({ category: categoryId }) : 0;
  print(`${rule.name}: ${count}`);
}
