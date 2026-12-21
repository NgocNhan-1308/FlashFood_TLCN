import {
  useContext,
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import PropTypes from "prop-types";
import "./FoodDisplay.scss";
import { StoreContext } from "../../context/StoreContext";
import FoodItem from "../FoodItem/FoodItem";
import axios from "axios";

const geocodeCache = new Map();
const roadDistanceCache = new Map();

const geocodeAddress = async (address) => {
  if (!address?.trim()) return null;
  if (geocodeCache.has(address)) return geocodeCache.get(address);

  try {
    let location = null;
    const photonResponse = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1&lang=vi`,
    );
    if (photonResponse.ok) {
      const photonResult = await photonResponse.json();
      const feature = photonResult?.features?.[0];
      if (feature?.geometry?.coordinates) {
        location = {
          lng: Number(feature.geometry.coordinates[0]),
          lat: Number(feature.geometry.coordinates[1]),
        };
      }
    }

    if (!location) {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(address)}`,
        { headers: { "Accept-Language": "vi" } },
      );
      const results = await response.json();
      if (results.length) {
        location = { lat: Number(results[0].lat), lng: Number(results[0].lon) };
      }
    }
    geocodeCache.set(address, location);
    return location;
  } catch {
    return null;
  }
};

const straightDistanceInKm = (from, to) => {
  const toRad = (value) => (value * Math.PI) / 180;
  const earthRadius = 6371;
  const latDistance = toRad(to.lat - from.lat);
  const lngDistance = toRad(to.lng - from.lng);
  const a =
    Math.sin(latDistance / 2) ** 2 +
    Math.cos(toRad(from.lat)) *
      Math.cos(toRad(to.lat)) *
      Math.sin(lngDistance / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const roadDistanceInKm = async (from, to) => {
  const key = `${from.lat},${from.lng};${to.lat},${to.lng}`;
  if (roadDistanceCache.has(key)) return roadDistanceCache.get(key);

  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false&steps=false`,
    );
    if (!response.ok) throw new Error("Không thể tính đường đi");

    const result = await response.json();
    const routeMeters = result?.routes?.[0]?.distance;
    if (!Number.isFinite(routeMeters)) throw new Error("Không có tuyến đường");

    const distanceKm = routeMeters / 1000;
    roadDistanceCache.set(key, distanceKm);
    return distanceKm;
  } catch {
    const fallback = straightDistanceInKm(from, to);
    roadDistanceCache.set(key, fallback);
    return fallback;
  }
};

const FoodDisplay = ({ category }) => {
  const { food_list, search = "", userName, url, isAuthenticated } =
    useContext(StoreContext);
  const [visibleCount, setVisibleCount] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef(null);
  const [defaultLocation, setDefaultLocation] = useState(null);
  const [foodDistances, setFoodDistances] = useState({});

  const displayName = userName || "bạn";

  // Lọc danh sách món ăn theo category và search
  const filteredList = useMemo(() => {
    if (!food_list.length) return [];

    return food_list.filter((item) => {
      if (!item) return false;

      const itemName = item.name ? item.name.toLowerCase() : "";
      const searchTerm = search.toLowerCase().trim();

      // 1. Nếu đang search thì bỏ qua category filter
      if (search.trim() !== "") {
        return itemName.includes(searchTerm);
      }

      // 2. Nếu chọn "All" thì hiển thị tất cả
      if (category === "All") return true;

      // Prefer the normalized ID prepared by StoreContext for legacy category values.
      const itemCategoryId =
        item.categoryId ||
        (item.category && typeof item.category === "object"
          ? item.category._id || item.category.id
          : item.category);

      // So sánh ID của món ăn với ID danh mục mà Menu gửi sang
      return String(itemCategoryId || "") === String(category);
    });
  }, [food_list, search, category]);

  // Danh sách hiển thị
  const displayList = useMemo(() => {
    return filteredList.slice(0, visibleCount);
  }, [filteredList, visibleCount]);

  // Kiểm tra còn món để load thêm không
  const hasMore = filteredList.length > visibleCount;
  const remainingCount = filteredList.length - visibleCount;

  // Xử lý load thêm món ăn
  const handleLoadMore = useCallback(() => {
    setIsLoading(true);
    setTimeout(() => {
      setVisibleCount((prev) => prev + 10);
      setIsLoading(false);
    }, 300);
  }, []);

  // Xử lý thu gọn về 10 món ban đầu
  const handleShowLess = useCallback(() => {
    setVisibleCount(10);
    const foodDisplay = document.getElementById("food-display");
    if (foodDisplay) {
      foodDisplay.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // Intersection Observer để lazy load component
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: "100px" },
    );

    if (sectionRef.current) {
      observer.observe(sectionRef.current);
    }

    return () => observer.disconnect();
  }, []);

  // Reset visibleCount khi category hoặc search thay đổi
  useEffect(() => {
    setVisibleCount(10);
  }, [category, search]);

  useEffect(() => {
    if (!isAuthenticated) {
      setDefaultLocation(null);
      setFoodDistances({});
      return;
    }

    let cancelled = false;
    axios
      .get(`${url}/api/user/profile`, { withCredentials: true })
      .then((response) => {
        if (cancelled || !response.data.success) return;
        const user = response.data.user;
        const lat = Number(user.latitude);
        const lng = Number(user.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
          setDefaultLocation({ lat, lng });
        } else {
          geocodeAddress(user.address).then((location) => {
            if (!cancelled) setDefaultLocation(location);
          });
        }
      })
      .catch(() => setDefaultLocation(null));

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, url]);

  useEffect(() => {
    if (!defaultLocation || !food_list.length) return;

    let cancelled = false;
    const calculateDistances = async () => {
      const entries = await Promise.all(
        food_list.map(async (item) => {
          const savedLatitude = Number(
            item.latitude ?? item.restaurantLatitude,
          );
          const savedLongitude = Number(
            item.longitude ?? item.restaurantLongitude,
          );
          const restaurantLocation =
            Number.isFinite(savedLatitude) &&
            Number.isFinite(savedLongitude) &&
            savedLatitude !== 0 &&
            savedLongitude !== 0
              ? { lat: savedLatitude, lng: savedLongitude }
              : await geocodeAddress(item.address);
          if (!restaurantLocation) return [item._id, null];
          const roadDistance = await roadDistanceInKm(
            defaultLocation,
            restaurantLocation,
          );
          return [item._id, roadDistance];
        }),
      );
      if (!cancelled) setFoodDistances(Object.fromEntries(entries));
    };

    calculateDistances();
    return () => {
      cancelled = true;
    };
  }, [defaultLocation, food_list]);

  if (!isVisible) {
    return (
      <div className="food-display" id="food-display" ref={sectionRef}>
        <div className="food-display-header">
          <h2>
            <span className="section-icon">🍽️</span>
            Các món ăn gần bạn nhất
          </h2>
        </div>
        <div className="food-skeleton-grid">
          {[...Array(10)].map((_, i) => (
            <div key={i} className="food-skeleton-card">
              <div className="skeleton-img shimmer"></div>
              <div className="skeleton-title shimmer"></div>
              <div className="skeleton-price shimmer"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="food-display" id="food-display" ref={sectionRef}>
      <div className="food-display-header">
        <h2>
          {search ? (
            <>
              <span className="search-icon">🔍</span>
              Kết quả tìm kiếm cho &quot;
              <span className="search-term">{search}</span>&quot;
            </>
          ) : (
            <>
              <span className="section-icon">🍽️</span>
              Các món ăn gần bạn nhất
            </>
          )}
        </h2>
        {search && (
          <p className="search-result-count">
            Tìm thấy {filteredList.length} món ăn
          </p>
        )}
      </div>

      <div className="food-display-list">
        {displayList.length > 0 ? (
          displayList.map((item, index) => (
            <FoodItem
              key={item._id || index}
              id={item._id}
              name={item.name}
              description={item.description}
              price={item.price}
              image={item.image}
              rating={item.rating}
              ratingCount={item.ratingCount}
              distanceKm={foodDistances[item._id]}
            />
          ))
        ) : (
          <div className="no-results">
            <div className="empty-icon">🍕</div>
            <h3>Không tìm thấy món ăn</h3>
            <p>
              Rất tiếc {displayName}, không có món nào phù hợp với tìm kiếm của
              bạn.
            </p>
            <small>💡 Thử tìm kiếm với từ khóa khác nhé!</small>
          </div>
        )}
      </div>

      {filteredList.length > 0 && (
        <div className="load-more-container">
          {hasMore && (
            <button
              className="btn-load-more"
              onClick={handleLoadMore}
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="loader-icon"></span>
                  Đang tải...
                </>
              ) : (
                <>
                  Xem thêm {remainingCount > 10 ? 10 : remainingCount} món ăn
                  <svg
                    className="arrow-icon"
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                  >
                    <path fill="currentColor" d="M7 10l5 5 5-5H7z" />
                  </svg>
                </>
              )}
            </button>
          )}

          {visibleCount > 10 && !hasMore && (
            <button className="btn-show-less" onClick={handleShowLess}>
              Thu gọn
              <svg
                className="arrow-icon up"
                viewBox="0 0 24 24"
                width="20"
                height="20"
              >
                <path fill="currentColor" d="M7 14l5-5 5 5H7z" />
              </svg>
            </button>
          )}

          <div className="food-stats">
            Hiển thị {displayList.length} / {filteredList.length} món
          </div>
        </div>
      )}
    </div>
  );
};

FoodDisplay.propTypes = {
  category: PropTypes.string.isRequired,
};

export default FoodDisplay;