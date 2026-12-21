import { useContext } from "react";
import PropTypes from "prop-types";
import "./Menu.scss";
import { StoreContext } from "../../context/StoreContext";
import { menu_list } from "../../assets/assets";

const normalizeCategoryName = (name) =>
  String(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const menuImageByName = new Map(
  menu_list.map((item) => [normalizeCategoryName(item.menu_name), item.menu_image]),
);

const menuImageAliases = {
  sang: "ansang",
  trua: "antrua",
  toi: "antoi",
  caphe: "cafe",
};

const Menu = ({ category, setCategory }) => {
  const { food_list, categories, getImageUrl } = useContext(StoreContext);

  const displayCategories = categories.map((cat) => {
    const foodsInCat = food_list.filter((f) => String(f.categoryId) === String(cat._id));
    const categoryName = normalizeCategoryName(cat.name);
    const menuName = menuImageAliases[categoryName] || categoryName;
    const categoryImage = cat.image
      ? cat.image.startsWith("http")
        ? cat.image
        : getImageUrl(cat.image.includes("/") ? cat.image : `/images/${cat.image}`)
      : foodsInCat.length > 0
        ? foodsInCat[0].image
        : menuImageByName.get(menuName) || "https://via.placeholder.com/100?text=Food";

    return {
      id: String(cat._id),
      name: cat.name,
      icon: cat.icon || "🍽️",
      image: categoryImage,
    };
  });

  const handleCategoryClick = (catId) => {
    setCategory((prev) => (prev === catId ? "All" : catId));
  };

  return (
    <section className="expl-menu" id="expl-menu" aria-labelledby="menu-title">
      <div className="menu-header">
        <span className="menu-eyebrow">MÓN NGON MỖI NGÀY</span>
        <h2 className="menu-title" id="menu-title">
          Khám phá thực đơn
        </h2>
        <p className="menu-subtitle">Chọn danh mục món ăn bạn yêu thích</p>
      </div>
      <div className="expl-menu-list">
        <button
          type="button"
          className={`expl-menu-list-item all-category ${category === "All" ? "active" : ""}`}
          onClick={() => setCategory("All")}
          aria-pressed={category === "All"}
        >
          <span className="all-category-icon" aria-hidden="true">🍽️</span>
          <span className="menu-item-name">Tất cả</span>
        </button>
        {displayCategories.map((cat) => {
          const isActive = category === cat.id;
          return (
            <button
              type="button"
              onClick={() => handleCategoryClick(cat.id)}
              key={cat.id}
              className={`expl-menu-list-item ${isActive ? "active" : ""}`}
              aria-pressed={isActive}
            >
              <span className="menu-item-image-wrapper">
                <img
                  src={cat.image}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = "https://via.placeholder.com/100?text=Food";
                  }}
                />
                <span className="menu-item-emoji" aria-hidden="true">{cat.icon}</span>
              </span>
              <span className="menu-item-name">{cat.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};

Menu.propTypes = {
  category: PropTypes.string.isRequired,
  setCategory: PropTypes.func.isRequired,
};

export default Menu;