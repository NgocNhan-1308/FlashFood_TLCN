// Run in mongosh after selecting the application database.
const category = db.categories.findOne({ name: "Hải Sản" });

if (!category) {
  print('Category "Hải Sản" was not found; nothing to delete.');
} else {
  const linkedFoods = db.foods.countDocuments({ category: category._id });

  if (linkedFoods > 0) {
    print(`Cannot delete "Hải Sản": ${linkedFoods} food item(s) still reference it.`);
    print("Reassign those foods to the correct category before running this script again.");
  } else {
    const result = db.categories.deleteOne({ _id: category._id });
    print(`Deleted "Hải Sản" category documents: ${result.deletedCount}`);
  }
}
