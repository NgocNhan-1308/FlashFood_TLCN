// Run in MongoDB Atlas mongosh after selecting the application database.
const categorySeedData = [
  { name: "Sáng", icon: "🌅", aliases: ["sang", "ansang", "ăn sáng"] },
  { name: "Trưa", icon: "☀️", aliases: ["trua", "antrua", "ăn trưa"] },
  { name: "Tối", icon: "🌙", aliases: ["toi", "antoi", "ăn tối"] },
  { name: "Ăn vặt", icon: "🍢", aliases: ["anvat"] },
  { name: "Bánh giò", icon: "🥟", aliases: ["banhgio"] },
  { name: "Bánh mì", icon: "🥖", aliases: ["banhmi"] },
  { name: "Bún riêu", icon: "🍜", aliases: ["bunrieu"] },
  { name: "Cà phê", icon: "☕", aliases: ["cafe", "cà phê"] },
  { name: "Cơm tấm", icon: "🍚", aliases: ["comtam"] },
  {
    name: "Cơm văn phòng",
    icon: "🍱",
    aliases: ["comvanphong", "cơm văn phòng"],
  },
  { name: "Hủ tiếu", icon: "🍜", aliases: ["hutieu"] },
  { name: "Lẩu", icon: "🍲", aliases: ["lau"] },
  { name: "Nước ép", icon: "🧃", aliases: ["nuocep", "nuoc ep"] },
  { name: "Sinh tố", icon: "🥤", aliases: ["sinhto"] },
  { name: "Trà sữa", icon: "🧋", aliases: ["trasua"] },
  { name: "Xôi mặn", icon: "🍙", aliases: ["xoiman"] },
];

const normalize = (value) =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const categoriesCollection = db.getCollection("categories");
const foodsCollection = db.getCollection("foods");
const existingCategories = categoriesCollection.find({}).toArray();
const categoryIdsByAlias = new Map();
let insertedCategories = 0;
let updatedCategories = 0;

for (const item of categorySeedData) {
  const aliases = [item.name, ...item.aliases].map(normalize);
  const existing =
    existingCategories.find((category) => normalize(category.name) === normalize(item.name)) ||
    existingCategories.find((category) => aliases.includes(normalize(category.name)));

  let categoryId;
  if (existing) {
    const updateFields = { name: item.name, icon: item.icon };
    if (existing.description === undefined) updateFields.description = "";
    if (existing.image === undefined) updateFields.image = "";
    categoriesCollection.updateOne(
      { _id: existing._id },
      { $set: updateFields },
    );
    categoryId = existing._id;
    updatedCategories += 1;
  } else {
    const result = categoriesCollection.insertOne({
      name: item.name,
      icon: item.icon,
      description: "",
      image: "",
    });
    categoryId = result.insertedId;
    insertedCategories += 1;
  }

  for (const alias of aliases) {
    categoryIdsByAlias.set(alias, categoryId);
  }
}

let migratedFoods = 0;
const unmatchedFoodCategories = new Set();

for (const food of foodsCollection.find({ category: { $type: "string" } }).toArray()) {
  const categoryValue = food.category.trim();
  let categoryId = categoryIdsByAlias.get(normalize(categoryValue));

  if (!categoryId && /^[a-f\d]{24}$/i.test(categoryValue)) {
    const referencedCategory = categoriesCollection.findOne({
      _id: ObjectId(categoryValue),
    });
    if (referencedCategory) categoryId = referencedCategory._id;
  }

  if (categoryId) {
    foodsCollection.updateOne(
      { _id: food._id },
      { $set: { category: categoryId } },
    );
    migratedFoods += 1;
  } else {
    unmatchedFoodCategories.add(categoryValue);
  }
}

print(`Database: ${db.getName()}`);
print(`Categories inserted: ${insertedCategories}`);
print(`Categories matched/updated (existing _id preserved): ${updatedCategories}`);
print(`Food category strings migrated to ObjectId: ${migratedFoods}`);
print(`Unmatched food category values: ${JSON.stringify([...unmatchedFoodCategories])}`);
