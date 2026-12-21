import { useCallback, useContext, useState } from "react";
import PropTypes from "prop-types";
import "./FoodItem.scss";
import { assets } from "../../assets/assets";
import { StoreContext } from "../../context/StoreContext";
import ReviewPopup from "../ReviewPopup/ReviewPopup";
import { useNavigate } from "react-router-dom";

const FoodItem = ({
  id,
  name,
  price,
  description,
  image,
  rating = 0,
  ratingCount = 0,
  distanceKm,
}) => {
  const { cartItems, addToCart, removeFromCart, getImageUrl } =
    useContext(StoreContext);
  const [showReview, setShowReview] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [displayRating, setDisplayRating] = useState(Number(rating) || 0);
  const [displayRatingCount, setDisplayRatingCount] = useState(
    Number(ratingCount) || 0,
  );
  const navigate = useNavigate();
  const updateReviewSummary = useCallback((nextRating, nextCount) => {
    setDisplayRating(nextRating);
    setDisplayRatingCount(nextCount);
  }, []);

  const handleNavigate = () => {
    navigate(`/product/${id}`);
    window.scrollTo(0, 0);
  };

  // Format giá tiền
  const formatPrice = (price) => {
    return price.toLocaleString("vi-VN") + "đ";
  };

  // Hiển thị toast notification
  const showNotification = (message) => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => {
      setShowToast(false);
    }, 2000);
  };

  // Xử lý thêm vào giỏ với animation
  const handleAddToCart = async () => {
    setIsAdding(true);
    addToCart(id);
    showNotification(` Đã thêm ${name} vào giỏ hàng!`);
    setTimeout(() => {
      setIsAdding(false);
    }, 300);
  };

  const handleRemoveFromCart = () => {
    removeFromCart(id);
    showNotification(`🗑️ Đã xóa ${name} khỏi giỏ hàng`);
  };

  const numericRating = Number.isFinite(Number(rating))
    ? Math.min(5, Math.max(0, Number(rating)))
    : 0;
  const currentRating =
    displayRatingCount > 0
      ? Number.isFinite(displayRating)
        ? Math.min(5, Math.max(0, displayRating))
        : numericRating
      : 5;
  const currentRatingText =
    currentRating === 0
      ? "0"
      : Number.isInteger(currentRating)
        ? String(currentRating)
        : currentRating.toFixed(1);
  const closeReview = useCallback(() => setShowReview(false), []);

  return (
    <>
      <div
        className="food-item"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div className="food-item-container">
          <div className="food-item-image-wrapper">
            <img
              className={`food-item-image ${isHovered ? "hovered" : ""}`}
              src={getImageUrl(image)}
              alt={name}
              onClick={handleNavigate}
            />
            <div className="food-item-overlay" onClick={handleNavigate}>
              <span>🔍 Xem chi tiết</span>
            </div>
          </div>

          <div className="food-item-action">
            {!cartItems[id] ? (
              <button
                className={`add-to-cart-btn ${isAdding ? "adding" : ""}`}
                onClick={handleAddToCart}
                disabled={isAdding}
              >
                {isAdding ? (
                  <>
                    <span className="spinner-small"></span>
                    Đang thêm...
                  </>
                ) : (
                  <>
                    <img src={assets.add_icon_white} alt="Thêm vào giỏ" />
                    <span>Thêm vào giỏ</span>
                  </>
                )}
              </button>
            ) : (
              <div className="food-item-counter">
                <button
                  onClick={handleRemoveFromCart}
                  className="counter-btn remove"
                >
                  <img src={assets.remove_icon_red} alt="Bớt" />
                </button>
                <span className="counter-number">{cartItems[id]}</span>
                <button onClick={handleAddToCart} className="counter-btn add">
                  <img src={assets.add_icon_green} alt="Thêm" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="food-item-info">
          <div className="food-item-name-rating">
            <p onClick={handleNavigate} className="food-item-name">
              {name}
            </p>
            <button
              type="button"
              className="food-item-rating"
              onClick={() => setShowReview(true)}
              title={`Xem đánh giá: ${currentRatingText} trên 5`}
              aria-label={`Xem đánh giá ${name}: ${currentRatingText} trên 5`}
            >
              <span className="food-item-stars" aria-hidden="true">
                {Array.from({ length: 5 }, (_, index) => {
                  const fill = Math.min(
                    100,
                    Math.max(0, (currentRating - index) * 100),
                  );
                  return (
                    <span
                      key={index}
                      className="food-item-star"
                      style={{ "--star-fill": `${fill}%` }}
                    >
                      ★
                    </span>
                  );
                })}
              </span>
              <span className="rating-count">({currentRatingText})</span>
            </button>
          </div>

          <p className="food-item-desc">{description}</p>

          <div className="food-item-price-wrapper">
            <span className="food-item-price">{formatPrice(price)}</span>
            <span className="food-item-price-right">
              {price > 100000 && <span className="price-badge">Hot 🔥</span>}
              {Number.isFinite(distanceKm) && (
                <span className="food-item-distance">
                  Cách {distanceKm.toFixed(2).replace(".", ",")} km
                </span>
              )}
            </span>
          </div>
        </div>

        {showReview && (
          <ReviewPopup
            foodId={id}
            foodName={name}
            initialRating={displayRatingCount > 0 ? currentRating : 0}
            initialTotalReviews={displayRatingCount}
            onRatingChange={updateReviewSummary}
            onClose={closeReview}
          />
        )}
      </div>

      {/* Toast Notification */}
      {showToast && (
        <div className={`toast-notification ${showToast ? "show" : ""}`}>
          <div className="toast-content">
            <span className="toast-icon">
              {toastMessage.includes("") ? "🎉" : "🗑️"}
            </span>
            <span className="toast-message">{toastMessage}</span>
          </div>
        </div>
      )}
    </>
  );
};

FoodItem.propTypes = {
  id: PropTypes.string.isRequired,
  name: PropTypes.string.isRequired,
  price: PropTypes.number.isRequired,
  description: PropTypes.string,
  image: PropTypes.string,
  rating: PropTypes.number,
  ratingCount: PropTypes.number,
  distanceKm: PropTypes.number,
};

export default FoodItem;
