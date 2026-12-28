import { useCallback, useContext, useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { StoreContext } from "../../context/StoreContext";
import ReviewList from "../Review/ReviewList";
import "./FoodDetail.scss";

const getCategoryId = (food) => {
  const category = food.categoryId ?? food.category;
  return typeof category === "object" && category !== null
    ? category._id || category.id
    : category;
};

const getCategoryName = (category) =>
  typeof category === "object" && category !== null
    ? category.name
    : category;

const FoodDetail = () => {
  const { foodId } = useParams();
  const navigate = useNavigate();
  const {
    food_list,
    addToCart,
    getImageUrl,
    userName,
    url,
  } = useContext(StoreContext);

  // State cho review
  const [averageRating, setAverageRating] = useState(0);
  const [totalReviews, setTotalReviews] = useState(0);
  const [quantity, setQuantity] = useState(1);

  // 1. Tìm món ăn hiện tại
  const foodItem = food_list.find(
    (item) => String(item._id) === String(foodId),
  );

  // 2. Logic lọc 5 món gợi ý cùng Category
  const [relatedProducts, setRelatedProducts] = useState([]);

  useEffect(() => {
    window.scrollTo(0, 0);

    if (foodItem && food_list.length > 0) {
      const categoryId = getCategoryId(foodItem);
      const suggestions = food_list
        .filter(
          (item) =>
            categoryId &&
            String(getCategoryId(item)) === String(categoryId) &&
            String(item._id) !== String(foodId),
        )
        .slice(0, 5);
      setRelatedProducts(suggestions);
    }
  }, [foodId, foodItem, food_list]);

  useEffect(() => {
    if (window.location.hash === "#reviews" && foodItem) {
      document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth" });
    }
  }, [foodId, foodItem]);

  // Lấy danh sách review
  const fetchReviews = useCallback(async () => {
    try {
      const response = await fetch(
        `${url}/api/review/food/${foodId}?page=1&limit=10`,
      );
      const data = await response.json();

      if (data.success) {
        setAverageRating(data.averageRating || 0);
        setTotalReviews(data.totalReviews || 0);
      }
    } catch (error) {
      console.error("Lỗi lấy review:", error);
    }
  }, [foodId, url]);

  useEffect(() => {
    if (foodId) {
      fetchReviews();
    }
  }, [fetchReviews, foodId]);

  // Render stars
  const renderStars = (rating, size = "small") => {
    const normalizedRating = Math.min(5, Math.max(0, Number(rating) || 0));
    return Array.from({ length: 5 }, (_, index) => {
      const fill = Math.min(
        100,
        Math.max(0, (normalizedRating - index) * 100),
      );
      return (
        <span
          key={index}
          className={`star ${size}`}
          style={{ "--star-fill": `${fill}%` }}
          aria-hidden="true"
        >
          ★
        </span>
      );
    });
  };

  // Lấy tên người dùng để hiển thị thân thiện
  const displayName = userName || "bạn";
  const displayedRating =
    totalReviews > 0
      ? Math.min(5, Math.max(0, Number(averageRating) || 0))
      : 5;

  if (food_list.length === 0) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
        <p>Đang tải dữ liệu...</p>
      </div>
    );
  }

  if (!foodItem) {
    return (
      <div className="error-container">
        <div className="error-content">
          <div className="error-icon">🍽️</div>
          <h2>Rất tiếc {displayName}!</h2>
          <p>Chúng tôi không tìm thấy món ăn bạn đang tìm kiếm.</p>
          <div className="error-actions">
            <button className="btn-primary" onClick={() => navigate("/")}>
              🏠 Về trang chủ
            </button>
            <button
              className="btn-secondary"
              onClick={() => navigate("/#expl-menu")}
            >
              🍕 Xem thực đơn
            </button>
          </div>
          <div className="error-suggestion">
            <p>
              💡 Gợi ý: Món ăn có thể đã được cập nhật hoặc không còn trong danh
              sách.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const categoryName =
    foodItem.categoryName ||
    getCategoryName(foodItem.category) ||
    "Chưa phân loại";

  return (
    <div className="food-detail">
      {/* KHỐI CHI TIẾT CHÍNH */}
      <div className="food-detail-container">
        <div className="food-detail-left">
          <img src={getImageUrl(foodItem.image)} alt={foodItem.name} />
        </div>

        <div className="food-detail-right">
          <nav className="breadcrumb">
            <span onClick={() => navigate("/")}>Trang chủ</span>
            <span className="separator">›</span>
            <span className="current">{foodItem.name}</span>
          </nav>

          <p className="category-tag">🍽️ {categoryName}</p>
          <h1 className="food-name">{foodItem.name}</h1>

          <div className="rating-section">
            <div
              className="stars"
              role="img"
              aria-label={`Đánh giá ${displayedRating.toFixed(1)} trên 5`}
            >
              {renderStars(displayedRating, "medium")}
            </div>
            <span className="rating-count">
              {displayedRating.toFixed(1)} ({totalReviews} đánh giá)
            </span>
          </div>

          <div className="status-section">
            <span className="status-open">● Đang mở cửa</span>
            <span className="time">06:00 - 21:00</span>
          </div>

          <div className="product-address">
            <span className="address-icon" aria-hidden="true">
              📍
            </span>
            <div>
              <span className="address-label">Địa chỉ cửa hàng</span>
              <p>{foodItem.address || "Chưa cập nhật địa chỉ"}</p>
            </div>
          </div>

          <div className="price-section">
            <span className="amount">{foodItem.price.toLocaleString()}</span>
            <span className="currency">₫</span>
          </div>

          <div className="service-info">
            <div className="info-item">
              <p className="label">PHÍ DỊCH VỤ</p>
              <p className="value highlight-orange">0.0% Phí dịch vụ</p>
            </div>
            <div className="info-item border-left">
              <p className="label">DỊCH VỤ BỞI</p>
              <p className="value highlight-black">FlashFood</p>
            </div>
          </div>

          <div className="description-box">
            <p className="label">MÔ TẢ MÓN ĂN</p>
            <p className="desc">
              {foodItem.description ||
                "Món ăn chuẩn vị Flash Food, được chế biến từ nguyên liệu tươi ngon mỗi ngày."}
            </p>
          </div>

          <div className="purchase-actions">
            <div className="quantity-selector" aria-label="Chọn số lượng">
              <button
                type="button"
                onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                disabled={quantity <= 1}
                aria-label="Giảm số lượng"
              >
                −
              </button>
              <span aria-live="polite">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((current) => current + 1)}
                aria-label="Tăng số lượng"
              >
                +
              </button>
            </div>
            <button
              type="button"
              className="add-to-cart-btn"
              onClick={() => addToCart(foodItem._id, quantity)}
            >
              🛒 THÊM {quantity > 1 ? `${quantity} SẢN PHẨM` : "VÀO GIỎ HÀNG"}
            </button>
          </div>
        </div>
      </div>

      {/* --- PHẦN ĐÁNH GIÁ (REVIEW) --- */}
      <ReviewList foodId={foodId} />

      {/* --- PHẦN GỢI Ý: 5 MÓN + 1 Ô XEM THÊM --- */}
      {relatedProducts.length > 0 && (
        <div className="related-products">
          <div className="related-header">
            <h2 className="related-title">Món ăn bạn có thể thích</h2>
            <span
              className="view-all-text"
              onClick={() => navigate("/#expl-menu")}
            >
              Xem tất cả
            </span>
          </div>

          <div className="related-grid">
            {relatedProducts.map((item) => (
              <div
                key={item._id}
                className="related-item-card"
                onClick={() => navigate(`/product/${item._id}`)}
              >
                <div className="related-img-wrapper">
                  <img src={getImageUrl(item.image)} alt={item.name} />
                </div>
                <div className="related-info">
                  <h3 className="related-name">{item.name}</h3>
                  <p className="related-price">
                    {item.price.toLocaleString()}đ
                  </p>
                </div>
              </div>
            ))}

            <div
              className="view-more-card"
              onClick={() => navigate("/#expl-menu")}
            >
              <div className="view-more-content">
                <div className="plus-icon">+</div>
                <p>Xem thêm</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FoodDetail;
