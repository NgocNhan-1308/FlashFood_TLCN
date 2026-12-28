import { useState, useEffect, useContext, useCallback } from "react";
import "./ReviewPopup.scss";
import { StoreContext } from "../../context/StoreContext";
import axios from "axios";
import { createPortal } from "react-dom";

const ReviewPopup = ({
  foodId,
  foodName,
  initialRating = 0,
  initialTotalReviews = 0,
  onRatingChange,
  onClose,
}) => {
  const { url, token } = useContext(StoreContext);
  const [reviews, setReviews] = useState([]);
  const [averageRating, setAverageRating] = useState(initialRating);
  const [totalReviews, setTotalReviews] = useState(initialTotalReviews);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [canReview, setCanReview] = useState(false);
  const [hasReviewed, setHasReviewed] = useState(false);
  const [reviewAccessChecked, setReviewAccessChecked] = useState(false);

  const fetchReviews = useCallback(async () => {
    try {
      const response = await axios.get(`${url}/api/review/food/${foodId}`);
      if (response.data.success) {
        setReviews(response.data.reviews);
        const nextAverage = Number(response.data.averageRating) || 0;
        const nextCount = Number(response.data.totalReviews) || 0;
        setAverageRating(nextAverage);
        setTotalReviews(nextCount);
        onRatingChange?.(nextAverage, nextCount);
      }
      if (token) {
        const accessResponse = await axios.get(
          `${url}/api/review/my-review/${foodId}`,
          {
            withCredentials: true,
            headers: { token },
          },
        );
        if (accessResponse.data.success) {
          setCanReview(accessResponse.data.canReview);
          setHasReviewed(Boolean(accessResponse.data.review));
          setReviewAccessChecked(true);
        }
      } else {
        setCanReview(false);
        setHasReviewed(false);
        setReviewAccessChecked(false);
      }
    } catch (err) {
      console.error("Error fetching reviews:", err);
    }
  }, [foodId, onRatingChange, token, url]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token) {
      setError("Vui lòng đăng nhập để đánh giá");
      return;
    }
    if (rating === 0) {
      setError("Vui lòng chọn số sao");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await axios.post(
        `${url}/api/review/add`,
        { foodId, rating, comment },
        { headers: { token } },
      );
      if (response.data.success) {
        setRating(0);
        setComment("");
        await fetchReviews();
      } else {
        setError(response.data.message);
      }
    } catch {
      setError("Có lỗi xảy ra, vui lòng thử lại");
    } finally {
      setLoading(false);
    }
  };

  const renderStars = (count, size = 16) => {
    return Array.from({ length: 5 }, (_, i) => (
      <span
        key={i}
        style={{ fontSize: size, color: i < count ? "#ffc107" : "#ddd" }}
      >
        &#9733;
      </span>
    ));
  };

  const formatDate = (dateValue) => {
    const date = new Date(dateValue);
    if (!dateValue || Number.isNaN(date.getTime())) return "Chưa rõ ngày";
    return date.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  return createPortal(
    <div className="review-popup-overlay" onClick={onClose}>
      <div
        className="review-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-popup-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="review-popup-header">
          <div>
            <h2 id="review-popup-title">Đánh giá</h2>
            <p className="review-food-name">{foodName}</p>
          </div>
          <button
            type="button"
            className="review-close"
            onClick={onClose}
            aria-label="Đóng đánh giá"
          >
            &times;
          </button>
        </div>

        <div className="review-summary">
          <div className="review-avg">
            <span className="avg-number">{averageRating}</span>
            <div>
              <div className="avg-stars">
                {renderStars(Math.round(averageRating), 20)}
              </div>
              <span className="review-count">{totalReviews} đánh giá</span>
            </div>
          </div>
        </div>

        {token && reviewAccessChecked && canReview && !hasReviewed && (
          <form className="review-form" onSubmit={handleSubmit}>
            <p className="form-label">Đánh giá của bạn:</p>
            <div className="star-input">
              {Array.from({ length: 5 }, (_, i) => (
                <span
                  key={i}
                  className={`star-select ${i < (hoverRating || rating) ? "active" : ""}`}
                  onClick={() => setRating(i + 1)}
                  onMouseEnter={() => setHoverRating(i + 1)}
                  onMouseLeave={() => setHoverRating(0)}
                >
                  &#9733;
                </span>
              ))}
              {rating > 0 && (
                <span className="rating-text">
                  {
                    [
                      "",
                      "Tệ",
                      "Không hài lòng",
                      "Bình thường",
                      "Hài lòng",
                      "Tuyệt vời",
                    ][rating]
                  }
                </span>
              )}
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Chia sẻ trải nghiệm của bạn..."
              rows={3}
            />
            {error && <p className="review-error">{error}</p>}
            <button type="submit" disabled={loading}>
              {loading ? "Đang gửi..." : "Gửi đánh giá"}
            </button>
          </form>
        )}
        {token && reviewAccessChecked && !canReview && !hasReviewed && (
          <p className="review-purchase-notice">
            Bạn cần đặt món này trước khi viết đánh giá.
          </p>
        )}
        {hasReviewed && (
          <p className="review-purchase-notice">
            Bạn đã gửi đánh giá cho món này.
          </p>
        )}

        <div className="review-list">
          {reviews.length === 0 ? (
            <p className="no-reviews">
              Chưa có đánh giá nào. Hãy là người đầu tiên!
            </p>
          ) : (
            reviews.map((review) => (
              <div key={review._id} className="review-item">
                <div className="review-item-header">
                  <div className="reviewer-info">
                    <span className="reviewer-name">
                      {review.userId?.name || "Ẩn danh"}
                    </span>
                    <span className="review-date">
                      {formatDate(review.createdAt || review.date)}
                    </span>
                  </div>
                  <div className="review-stars">
                    {renderStars(review.rating)}
                  </div>
                </div>
                {review.comment && (
                  <p className="review-comment">{review.comment}</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ReviewPopup;
