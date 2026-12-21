import { useCallback, useContext, useState, useEffect, useRef } from "react";
import PropTypes from "prop-types";
import "./Order.scss";
import { StoreContext } from "../../context/StoreContext";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { QRCodeSVG } from "qrcode.react";
import {
  formatVietnameseAddress,
  hasStreetAddressParts,
  isCoordinateAddress,
} from "../../utils/address";

// Import ảnh MoMo
import momoLogo from "../../assets/momo-logo.png";

const geocodeAddress = async (address) => {
  if (!address?.trim()) return null;
  try {
    const photonResponse = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1&lang=vi`,
    );
    if (photonResponse.ok) {
      const photonResult = await photonResponse.json();
      const feature = photonResult?.features?.[0];
      if (feature?.geometry?.coordinates) {
        return {
          lat: Number(feature.geometry.coordinates[1]),
          lng: Number(feature.geometry.coordinates[0]),
          address: formatVietnameseAddress(feature.properties) || address,
        };
      }
    }
  } catch {
    // Try Nominatim fallback below.
  }

  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(address)}`,
    { headers: { "Accept-Language": "vi" } },
  );
  if (!response.ok) return null;
  const results = await response.json();
  if (!results.length) return null;
  return {
    lat: Number(results[0].lat),
    lng: Number(results[0].lon),
    address: formatVietnameseAddress(results[0].address) || results[0].display_name,
  };
};

const reverseGeocodeAddress = async ({ lat, lng }) => {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}&accept-language=vi`,
    { headers: { "Accept-Language": "vi" } },
  );
  if (!response.ok) throw new Error("Không thể tra cứu địa chỉ");
  const result = await response.json();
  const address = hasStreetAddressParts(result.address)
    ? formatVietnameseAddress(result.address)
    : "";
  if (!address) throw new Error("Không tìm thấy địa chỉ");
  return address;
};

const loadLeaflet = () => {
  if (window.L) return Promise.resolve(window.L);

  if (!document.querySelector('link[data-leaflet-map]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    css.dataset.leafletMap = "true";
    document.head.appendChild(css);
  }

  return new Promise((resolve, reject) => {
    if (document.querySelector("script[data-leaflet-map]")) {
      document.querySelector("script[data-leaflet-map]").addEventListener("load", () => resolve(window.L));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.dataset.leafletMap = "true";
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error("Không thể tải bản đồ"));
    document.body.appendChild(script);
  });
};

const distanceInKm = (from, to) => {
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
  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false&steps=false`,
    );
    if (!response.ok) throw new Error("Không thể tính đường đi");
    const result = await response.json();
    const meters = result?.routes?.[0]?.distance;
    if (Number.isFinite(meters)) return meters / 1000;
  } catch {
    // Fallback to straight-line distance if routing is unavailable.
  }
  return distanceInKm(from, to);
};

const calculateDeliveryFee = (distanceKm) => {
  if (!Number.isFinite(distanceKm)) return 15000;
  return Math.min(35000, Math.max(15000, Math.round((15000 + distanceKm * 5000) / 1000) * 1000));
};

const DeliveryMap = ({ value, onChange, restaurantLocation }) => {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markers = useRef({});
  const valueRef = useRef(value);
  valueRef.current = value;
  const [mapStatus, setMapStatus] = useState("Đang tải bản đồ...");
  const [searchAddress, setSearchAddress] = useState("");
  const [searching, setSearching] = useState(false);
  const [pendingLocation, setPendingLocation] = useState(null);
  const reverseLookupId = useRef(0);

  const updateDeliveryMarker = useCallback((location, popupText) => {
    const map = mapInstance.current;
    const L = window.L;
    if (!map || !L) return;

    const position = L.latLng(location.lat, location.lng);
    if (!markers.current.delivery) {
      const deliveryIcon = L.divIcon({
        className: "flash-map-marker delivery-marker",
        html: "G",
        iconSize: [36, 36],
        iconAnchor: [18, 36],
      });
      markers.current.delivery = L.marker(position, { icon: deliveryIcon }).addTo(map);
    } else {
      markers.current.delivery.setLatLng(position);
    }

    const popupContent = document.createElement("div");
    popupContent.textContent = popupText;
    markers.current.delivery.bindPopup(popupContent).openPopup();
  }, []);

  const setLocationCandidate = useCallback((location) => {
    setPendingLocation(location);
    updateDeliveryMarker(location, location.address || "Đang tra cứu địa chỉ...");
  }, [updateDeliveryMarker]);

  useEffect(() => {
    let cancelled = false;

    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapRef.current || mapInstance.current) return;

        const currentValue = valueRef.current;
        const hasCurrentLocation =
          currentValue.lat !== null &&
          currentValue.lat !== undefined &&
          currentValue.lng !== null &&
          currentValue.lng !== undefined &&
          Number.isFinite(Number(currentValue.lat)) &&
          Number.isFinite(Number(currentValue.lng));
        const initial = hasCurrentLocation
          ? [currentValue.lat, currentValue.lng]
          : restaurantLocation
            ? [restaurantLocation.lat, restaurantLocation.lng]
            : [10.7769, 106.7009];
        const map = L.map(mapRef.current).setView(initial, hasCurrentLocation ? 15 : 14);
        mapInstance.current = map;

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 19,
        }).addTo(map);

        const restaurantIcon = L.divIcon({
          className: "flash-map-marker restaurant-marker",
          html: "R",
          iconSize: [36, 36],
          iconAnchor: [18, 36],
        });
        if (restaurantLocation) {
          markers.current.restaurant = L.marker(
            [restaurantLocation.lat, restaurantLocation.lng],
            { icon: restaurantIcon },
          ).addTo(map).bindPopup(restaurantLocation.name);
        }
        if (hasCurrentLocation) {
          updateDeliveryMarker(currentValue, currentValue.address || "Điểm giao hàng");
        }

        map.on("click", async (event) => {
          const selected = { lat: event.latlng.lat, lng: event.latlng.lng };
          const requestId = ++reverseLookupId.current;
          setSearching(false);
          setLocationCandidate(selected);
          setMapStatus("Đang tra cứu địa chỉ tại vị trí đã chọn...");

          try {
            const address = await reverseGeocodeAddress(selected);
            if (requestId !== reverseLookupId.current) return;
            setLocationCandidate({ ...selected, address });
            setMapStatus("Đã tìm thấy địa chỉ. Nhấn “Chọn địa chỉ này” để xác nhận.");
          } catch {
            if (requestId !== reverseLookupId.current) return;
            setPendingLocation(null);
            updateDeliveryMarker(selected, "Không tìm thấy địa chỉ");
            setMapStatus("Không tìm được địa chỉ tại điểm này. Hãy chọn gần đường hoặc tìm bằng ô phía trên.");
          }
        });

        setMapStatus("Nhấn trực tiếp vào bản đồ để chọn điểm giao hàng");
      })
      .catch((error) => setMapStatus(error.message));

    return () => {
      cancelled = true;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
        markers.current = {};
      }
    };
  }, [restaurantLocation, setLocationCandidate, updateDeliveryMarker]);

  useEffect(() => {
    if (
      !mapInstance.current ||
      value.lat === null ||
      value.lat === undefined ||
      value.lng === null ||
      value.lng === undefined ||
      !Number.isFinite(Number(value.lat)) ||
      !Number.isFinite(Number(value.lng)) ||
      !window.L
    ) return;
    const L = window.L;
    updateDeliveryMarker(value, value.address || "Điểm giao hàng");
    if (!restaurantLocation) return;

    if (markers.current.route) {
      mapInstance.current.removeLayer(markers.current.route);
    }
    markers.current.route = L.polyline(
      [
        [restaurantLocation.lat, restaurantLocation.lng],
        [value.lat, value.lng],
      ],
      { color: "#ff5a1f", weight: 4, dashArray: "8 8" },
    ).addTo(mapInstance.current);
    mapInstance.current.fitBounds(markers.current.route.getBounds(), { padding: [35, 35] });
  }, [value, restaurantLocation, updateDeliveryMarker]);

  const findAddress = async (event) => {
    event.preventDefault();
    const query = searchAddress.trim();
    if (!query) return;

    const requestId = ++reverseLookupId.current;
    setSearching(true);
    setPendingLocation(null);
    setMapStatus("Đang tìm địa chỉ...");
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query)}`,
        { headers: { "Accept-Language": "vi" } },
      );
      if (!response.ok) throw new Error("Không thể tìm địa chỉ");
      const results = await response.json();
      if (requestId !== reverseLookupId.current) return;
      if (!results.length) {
        setMapStatus("Không tìm thấy địa chỉ này");
        return;
      }

      const selected = {
        lat: Number(results[0].lat),
        lng: Number(results[0].lon),
        address: formatVietnameseAddress(results[0].address) || results[0].display_name,
      };
      if (!Number.isFinite(selected.lat) || !Number.isFinite(selected.lng)) {
        setMapStatus("Địa chỉ tìm được không có tọa độ hợp lệ.");
        return;
      }
      setLocationCandidate(selected);
      mapInstance.current?.setView([selected.lat, selected.lng], 16);
      setMapStatus("Đã tìm thấy địa chỉ. Nhấn “Chọn địa chỉ này” để xác nhận.");
    } catch {
      if (requestId === reverseLookupId.current) {
        setMapStatus("Không thể tìm địa chỉ lúc này");
      }
    } finally {
      setSearching(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setMapStatus("Trình duyệt không hỗ trợ định vị");
      return;
    }
    const requestId = ++reverseLookupId.current;
    setSearching(false);
    setPendingLocation(null);
    setMapStatus("Đang lấy vị trí hiện tại...");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (requestId !== reverseLookupId.current) return;
        const selected = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setLocationCandidate(selected);
        mapInstance.current?.setView([selected.lat, selected.lng], 16);
        setMapStatus("Đang tra cứu địa chỉ vị trí hiện tại...");

        try {
          const address = await reverseGeocodeAddress(selected);
          if (requestId !== reverseLookupId.current) return;
          setLocationCandidate({ ...selected, address });
          setMapStatus("Đã tìm thấy địa chỉ. Nhấn “Chọn địa chỉ này” để xác nhận.");
        } catch {
          if (requestId !== reverseLookupId.current) return;
          setPendingLocation(null);
          updateDeliveryMarker(selected, "Không tìm thấy địa chỉ");
          setMapStatus("Không thể tra cứu địa chỉ vị trí hiện tại. Hãy thử lại hoặc tìm bằng ô phía trên.");
        }
      },
      () => {
        if (requestId === reverseLookupId.current) {
          setMapStatus("Không thể truy cập vị trí. Hãy bật quyền định vị.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const confirmLocation = () => {
    if (!pendingLocation?.address) return;
    reverseLookupId.current += 1;
    setSearching(false);
    onChange(pendingLocation);
    setPendingLocation(null);
    setMapStatus(`Đã chọn: ${pendingLocation.address}`);
  };

  return (
    <div className="delivery-map-section">
      <div className="delivery-map-actions">
        <form onSubmit={findAddress} className="delivery-map-search">
          <input
            value={searchAddress}
            onChange={(event) => setSearchAddress(event.target.value)}
            placeholder="Tìm địa chỉ giao hàng..."
            aria-label="Tìm địa chỉ giao hàng"
          />
          <button type="submit" disabled={searching}>
            {searching ? "..." : "Tìm"}
          </button>
        </form>
        <button type="button" className="delivery-location-button" onClick={useMyLocation}>
          📍 Vị trí của tôi
        </button>
      </div>
      <div ref={mapRef} className="delivery-map" />
      <p className="delivery-map-status">{mapStatus}</p>
      <div className="delivery-map-selection" aria-live="polite">
        {pendingLocation ? (
          <>
            <div className="delivery-map-selection-address">
              <small>{pendingLocation.address ? "Địa chỉ tìm được" : "Đang xác định địa chỉ"}</small>
              <strong>{pendingLocation.address || "Vui lòng đợi trong giây lát..."}</strong>
            </div>
            {pendingLocation.address && (
              <button type="button" onClick={confirmLocation}>
                Chọn địa chỉ này
              </button>
            )}
          </>
        ) : value.address ? (
          <div className="delivery-map-selection-address">
            <small>Địa chỉ đang được chọn</small>
            <strong>{value.address}</strong>
          </div>
        ) : (
          <p>Chưa chọn địa chỉ giao hàng.</p>
        )}
      </div>
    </div>
  );
};

DeliveryMap.propTypes = {
  value: PropTypes.shape({
    lat: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    lng: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    address: PropTypes.string,
  }).isRequired,
  onChange: PropTypes.func.isRequired,
  restaurantLocation: PropTypes.shape({
    lat: PropTypes.number.isRequired,
    lng: PropTypes.number.isRequired,
    name: PropTypes.string,
  }),
};

const Order = () => {
  const {
    getTotalCartAmount,
    isAuthenticated,
    userName,
    url,
    logout,
    food_list,
    cartItems,
    setCartItems,
    discount,
    setDiscount,
    setPromoCode,
  } = useContext(StoreContext);

  const navigate = useNavigate();

  const [data, setData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    address: "",
    city: "",
    state: "",
    country: "Việt Nam",
    phone: "",
  });

  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState(null);

  const [showQrModal, setShowQrModal] = useState(false);
  const [qrCodeValue, setQrCodeValue] = useState("");
  const [qrProvider, setQrProvider] = useState("");
  const [pendingOrderAmount, setPendingOrderAmount] = useState(0);
  const [paymentError, setPaymentError] = useState("");
  const [completedOrder, setCompletedOrder] = useState(null);
  const [deliveryLocation, setDeliveryLocation] = useState({
    lat: null,
    lng: null,
    address: "",
  });
  const [addressVerified, setAddressVerified] = useState(false);
  const [addressError, setAddressError] = useState("");
  const [restaurantLocation, setRestaurantLocation] = useState(null);
  const [restaurantAddress, setRestaurantAddress] = useState("");
  const [defaultAddress, setDefaultAddress] = useState(null);
  const [deliveryMode, setDeliveryMode] = useState("");
  const [roadDeliveryDistance, setRoadDeliveryDistance] = useState(null);

  const handleOrderSuccess = useCallback(
    (orderId, method, amount) => {
      setCompletedOrder({
        id: orderId,
        amount,
        paymentMethod: method,
      });
      setCartItems({});
      setDiscount(0);
      setPromoCode("");
      setPendingOrderAmount(0);
    },
    [setCartItems, setDiscount, setPromoCode],
  );

  // Lấy thông tin từ profile
  useEffect(() => {
    const fetchUserProfile = async () => {
      if (!isAuthenticated) {
        setIsLoadingProfile(false);
        return;
      }

      setIsLoadingProfile(true);
      setProfileError(null);

      try {
        const response = await axios.get(url + "/api/user/profile", {
          withCredentials: true,
        });

        if (response.data.success) {
          const user = response.data.user;
          const latitude = Number(user.latitude);
          const longitude = Number(user.longitude);
          const hasCoordinates =
            Number.isFinite(latitude) &&
            Number.isFinite(longitude) &&
            latitude !== 0 &&
            longitude !== 0;
          const addressNeedsRepair = hasCoordinates && isCoordinateAddress(user.address);
          let profileAddress = user.address || "";

          if (addressNeedsRepair) {
            try {
              profileAddress = await reverseGeocodeAddress({ lat: latitude, lng: longitude });
            } catch (lookupError) {
              console.error("Không thể khôi phục địa chỉ từ tọa độ đã lưu:", lookupError);
              profileAddress = "";
            }
          }

          const fullName = user.name || userName || "";
          const spaceIndex = fullName.indexOf(" ");
          const firstName =
            spaceIndex === -1 ? fullName : fullName.substring(0, spaceIndex);
          const lastName =
            spaceIndex === -1 ? "" : fullName.substring(spaceIndex + 1);

          setData({
            firstName: firstName,
            lastName: lastName,
            email: user.email || "",
            phone: user.phone || "",
            address: profileAddress,
            city: user.city || "",
            state: user.state || "",
            country: user.country || "Việt Nam",
          });
          setDefaultAddress(
            profileAddress &&
              hasCoordinates
              ? {
                  address: profileAddress,
                  lat: latitude,
                  lng: longitude,
                }
              : null,
          );
          if (
            profileAddress &&
            hasCoordinates
          ) {
            setDeliveryLocation({
              address: profileAddress,
              lat: latitude,
              lng: longitude,
            });
            setDeliveryMode("default");
            setAddressVerified(true);
            setAddressError(
              addressNeedsRepair
                ? "Đã khôi phục địa chỉ chi tiết từ tọa độ đã lưu."
                : "Đã sử dụng địa chỉ mặc định của tài khoản.",
            );
          } else if (addressNeedsRepair) {
            setDeliveryLocation({ address: "", lat: null, lng: null });
            setDeliveryMode("");
            setAddressVerified(false);
            setAddressError("Địa chỉ cũ chỉ có tọa độ. Hãy chọn lại vị trí hoặc nhập số nhà, đường, phường.");
          }
        }
      } catch (error) {
        console.error("Lỗi lấy profile:", error);
        if (error.response?.status === 401) {
          setProfileError("Phiên đăng nhập hết hạn, vui lòng đăng nhập lại!");
          logout();
        } else {
          setProfileError("Không thể tải thông tin cá nhân");
        }
      } finally {
        setIsLoadingProfile(false);
      }
    };

    fetchUserProfile();
  }, [isAuthenticated, url, userName, logout]);

  useEffect(() => {
    const restaurantItem = food_list.find(
      (item) => cartItems[item._id] > 0 && item.address?.trim(),
    );
    const nextAddress = restaurantItem?.address?.trim() || "";
    setRestaurantAddress(nextAddress);

    if (!nextAddress) {
      setRestaurantLocation(null);
      return;
    }

    let cancelled = false;
    const savedLatitude = Number(
      restaurantItem.latitude ?? restaurantItem.restaurantLatitude,
    );
    const savedLongitude = Number(
      restaurantItem.longitude ?? restaurantItem.restaurantLongitude,
    );

    if (
      Number.isFinite(savedLatitude) &&
      Number.isFinite(savedLongitude) &&
      savedLatitude !== 0 &&
      savedLongitude !== 0
    ) {
      setRestaurantLocation({
        lat: savedLatitude,
        lng: savedLongitude,
        address: nextAddress,
        name: restaurantItem.name || "Flash Food",
      });
    } else {
      geocodeAddress(nextAddress).then((location) => {
        if (cancelled) return;
        setRestaurantLocation(
          location
            ? { ...location, name: restaurantItem.name || "Flash Food" }
            : null,
        );
      });
    }

    return () => {
      cancelled = true;
    };
  }, [food_list, cartItems]);

  const onChangeHandler = (e) => {
    setData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (e.target.name === "address" || e.target.name === "city" || e.target.name === "state") {
      setDeliveryMode("");
      setAddressVerified(false);
      setAddressError("");
      setDeliveryLocation((current) => ({ ...current, lat: null, lng: null }));
    }
  };

  useEffect(() => {
    if (!restaurantLocation || !deliveryLocation.lat || !deliveryLocation.lng) {
      setRoadDeliveryDistance(null);
      return;
    }

    let cancelled = false;
    roadDistanceInKm(restaurantLocation, deliveryLocation).then((distanceKm) => {
      if (!cancelled) setRoadDeliveryDistance(distanceKm);
    });

    return () => {
      cancelled = true;
    };
  }, [restaurantLocation, deliveryLocation.lat, deliveryLocation.lng]);

  const deliveryDistance = roadDeliveryDistance;
  const deliveryFee = getTotalCartAmount() === 0
    ? 0
    : calculateDeliveryFee(deliveryDistance);

  const handleDeliveryLocationChange = (location) => {
    setDeliveryMode("new");
    setDeliveryLocation((current) => ({ ...current, ...location }));
    if (location.address) {
      setData((current) => ({ ...current, address: location.address }));
    }
    setAddressVerified(Boolean(location.lat && location.lng));
    setAddressError(
      location.lat && location.lng
        ? location.address || "Địa chỉ đã được xác nhận trên bản đồ."
        : "Không tìm thấy địa chỉ này.",
    );
  };

  const verifyAddressOnMap = async () => {
    const fullAddress = [data.address, data.state, data.city, data.country]
      .filter(Boolean)
      .join(", ");
    if (!data.address?.trim()) {
      setAddressVerified(false);
      setAddressError("Vui lòng nhập địa chỉ giao hàng.");
      return;
    }

    setAddressError("Đang kiểm tra địa chỉ...");
    const location = await geocodeAddress(fullAddress);
    if (!location) {
      setAddressVerified(false);
      setDeliveryLocation((current) => ({ ...current, lat: null, lng: null, address: "" }));
      setAddressError("Không tìm thấy địa chỉ. Vui lòng nhập địa chỉ chính xác.");
      return;
    }

    setDeliveryLocation(location);
    setAddressVerified(true);
    setAddressError("Địa chỉ đã được xác nhận trên bản đồ.");
  };

  const useDefaultAddress = () => {
    if (
      !defaultAddress ||
      !Number.isFinite(defaultAddress.lat) ||
      !Number.isFinite(defaultAddress.lng)
    ) {
      setAddressError("Tài khoản chưa có địa chỉ mặc định hợp lệ.");
      setAddressVerified(false);
      return;
    }

    const location = {
      lat: defaultAddress.lat,
      lng: defaultAddress.lng,
      address: defaultAddress.address,
    };
    setDeliveryLocation(location);
    setDeliveryMode("default");
    setData((current) => ({ ...current, address: defaultAddress.address }));
    setAddressVerified(true);
    setAddressError("Đã sử dụng địa chỉ mặc định của tài khoản.");
  };

  const selectPaymentMethod = (method) => {
    setPaymentMethod(method);
    setPaymentError("");
  };

  const placeOrder = async (e) => {
    e.preventDefault();
    if (getTotalCartAmount() === 0) return alert("Giỏ hàng trống!");
    if (!isAuthenticated) return alert("Vui lòng đăng nhập để đặt hàng!");

    if (!data.firstName || !data.email || !data.phone || !data.address) {
      alert("Vui lòng cập nhật đầy đủ thông tin trong trang cá nhân!");
      return;
    }
    if (!deliveryLocation.lat || !deliveryLocation.lng) {
      alert("Vui lòng chọn vị trí giao hàng trên bản đồ!");
      return;
    }
    if (!addressVerified) {
      alert("Vui lòng kiểm tra địa chỉ giao hàng trên bản đồ!");
      return;
    }
    if (!deliveryMode) {
      alert("Vui lòng chọn địa chỉ mặc định hoặc nhập vị trí giao hàng mới!");
      return;
    }
    const orderItems = [];
    food_list.forEach((item) => {
      if (cartItems[item._id] > 0) {
        orderItems.push({
          foodId: item._id,
          name: item.name,
          price: item.price,
          quantity: cartItems[item._id],
          image: item.image,
        });
      }
    });

    const discountedAmount = Math.round(
      getTotalCartAmount() * (1 - discount / 100),
    );
    const finalAmount = discountedAmount + deliveryFee;

    const orderData = {
      items: orderItems,
      amount: finalAmount,
      address: {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        address: data.address,
        city: data.city || "",
        state: data.state || "",
        country: data.country || "Việt Nam",
        note: note,
        restaurantAddress: restaurantAddress || "",
        restaurantLatitude: restaurantLocation?.lat ?? null,
        restaurantLongitude: restaurantLocation?.lng ?? null,
        latitude: deliveryLocation.lat,
        longitude: deliveryLocation.lng,
        distanceKm: Number(deliveryDistance?.toFixed(2) || 0),
        deliveryFee,
      },
      paymentMethod,
    };

    setLoading(true);
    setPaymentError("");

    try {
      // ========== COD ==========
      if (paymentMethod === "cod") {
        const response = await axios.post(`${url}/api/order/place`, orderData, {
          withCredentials: true,
        });

        if (response.data.success) {
          handleOrderSuccess(
            response.data.orderId,
            "cod",
            response.data.order?.amount ?? orderData.amount,
          );
        } else {
          alert(response.data.message || "Đặt hàng thất bại!");
        }
      }
      // ========== MOMO ==========
      else if (paymentMethod === "momo") {
        setPendingOrderAmount(finalAmount);
        setQrCodeValue(
          `Flash Food | MoMo | QR xem thong tin don hang | So tien: ${finalAmount} VND`,
        );
        setQrProvider("momo");
        setPaymentError("");
        setShowQrModal(true);
      } else if (paymentMethod === "zalopay" || paymentMethod === "vnpay") {
        const providerName = paymentMethod === "zalopay" ? "ZaloPay" : "VNPAY";
        setPendingOrderAmount(finalAmount);
        setQrCodeValue(
          `Flash Food | ${providerName} | QR xem thong tin don hang | So tien: ${finalAmount} VND`,
        );
        setQrProvider(paymentMethod);
        setPaymentError("");
        setShowQrModal(true);
      }
    } catch (error) {
      console.error("===== LỖI ORDER =====", error);

      if (error.response?.status === 401) {
        alert("Phiên đăng nhập hết hạn, vui lòng đăng nhập lại!");
        logout();
      } else if (error.response?.status === 404) {
        alert(
          "API thanh toán MoMo không tìm thấy (404). Vui lòng kiểm tra backend!",
        );
      } else {
        setPaymentError(
          error.response?.data?.message ||
            error.message ||
            "Đã xảy ra lỗi! Vui lòng thử lại.",
        );
      }
    } finally {
      setLoading(false);
    }
  };

  if (isLoadingProfile) {
    return (
      <div className="order-page">
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Đang tải thông tin...</p>
        </div>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="order-page">
        <div className="error-container">
          <div className="error-icon">⚠️</div>
          <h3>Không thể tải thông tin</h3>
          <p>{profileError}</p>
          <button onClick={() => window.location.reload()}>Thử lại</button>
        </div>
      </div>
    );
  }

  if (completedOrder) {
    return (
      <div className="order-page order-success-page">
        <section className="order-success-card" aria-live="polite">
          <div className="order-success-icon" aria-hidden="true">
            <svg viewBox="0 0 52 52">
              <path d="M14 27.5 22 35l16-18" />
            </svg>
          </div>
          <p className="order-success-eyebrow">ĐẶT HÀNG THÀNH CÔNG</p>
          <h1>Cảm ơn bạn đã đặt hàng!</h1>
          <p className="order-success-description">
            Đơn hàng đã được ghi nhận. Chúng tôi sẽ sớm chuẩn bị và giao món
            ngon đến bạn.
          </p>

          <div className="order-success-summary">
            <div>
              <span>Mã đơn hàng</span>
              <strong>{completedOrder.id || "Đã ghi nhận"}</strong>
            </div>
            <div>
              <span>Tổng thanh toán</span>
              <strong>{completedOrder.amount.toLocaleString("vi-VN")}₫</strong>
            </div>
            <div>
              <span>Phương thức</span>
              <strong>
                {completedOrder.paymentMethod === "momo"
                  ? "MoMo"
                  : completedOrder.paymentMethod === "zalopay"
                    ? "ZaloPay · Đã thanh toán"
                    : completedOrder.paymentMethod === "vnpay"
                      ? "VNPAY · Đã thanh toán"
                      : "Thanh toán khi nhận hàng"}
              </strong>
            </div>
          </div>

          <div className="order-success-next">
            <span className="order-success-next-icon" aria-hidden="true">
              ✓
            </span>
            <p>
              Bạn có thể theo dõi trạng thái và xem chi tiết đơn hàng trong mục
              <strong> Đơn hàng của tôi</strong>.
            </p>
          </div>

          <div className="order-success-actions">
            <button
              className="order-success-primary"
              onClick={() =>
                navigate(
                  completedOrder.id
                    ? `/order/${completedOrder.id}`
                    : "/myorders",
                )
              }
            >
              Theo dõi đơn hàng
              <span aria-hidden="true">→</span>
            </button>
            <button
              className="order-success-secondary"
              onClick={() => navigate("/")}
            >
              Tiếp tục mua sắm
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="order-page">
      <form className="order-container" onSubmit={placeOrder}>
        {/* BÊN TRÁI: THÔNG TIN KHÁCH HÀNG */}
        <div className="order-left">
          <div className="order-card">
            <h2 className="card-title">📋 Thông tin giao hàng</h2>

            <div className="info-display">
              <div className="info-row">
                <span className="label">👤 Họ tên:</span>
                <span className="value">
                  {data.firstName} {data.lastName}
                </span>
              </div>
              <div className="info-row">
                <span className="label">📧 Email:</span>
                <span className="value">{data.email}</span>
              </div>
              <div className="info-row">
                <span className="label">📞 Số điện thoại:</span>
                <span className="value">{data.phone}</span>
              </div>
              <div className="info-row">
                <span className="label">📍 Địa chỉ:</span>
                <span className="value">{data.address || "Chưa cập nhật"}</span>
              </div>
            </div>

            <details className="edit-details">
              <summary>✏️ Sửa thông tin giao hàng (nếu cần)</summary>
              <div className="edit-form">
                <div className="multi-fields">
                  <input
                    name="firstName"
                    onChange={onChangeHandler}
                    value={data.firstName}
                    type="text"
                    placeholder="Họ"
                  />
                  <input
                    name="lastName"
                    onChange={onChangeHandler}
                    value={data.lastName}
                    type="text"
                    placeholder="Tên"
                  />
                </div>
                <input
                  name="email"
                  onChange={onChangeHandler}
                  value={data.email}
                  type="email"
                  placeholder="Email nhận thông báo"
                />
                <input
                  name="phone"
                  onChange={onChangeHandler}
                  value={data.phone}
                  type="tel"
                  placeholder="Số điện thoại liên hệ"
                />
                <input
                  name="address"
                  onChange={onChangeHandler}
                  value={data.address}
                  type="text"
                  placeholder="Địa chỉ chi tiết (Số nhà, tên đường)"
                />
                <button
                  type="button"
                  className="verify-address-button"
                  onClick={verifyAddressOnMap}
                >
                  📍 Kiểm tra địa chỉ trên bản đồ
                </button>
                {addressError && (
                  <p className={addressVerified ? "address-verified" : "address-error"}>
                    {addressError}
                  </p>
                )}
                <div className="multi-fields">
                  <input
                    name="city"
                    onChange={onChangeHandler}
                    value={data.city}
                    type="text"
                    placeholder="Thành phố"
                  />
                  <input
                    name="state"
                    onChange={onChangeHandler}
                    value={data.state}
                    type="text"
                    placeholder="Quận / Huyện"
                  />
                </div>
              </div>
            </details>

            <div className="delivery-location-card">
              <div className="delivery-location-heading">
                <h3>📍 Chọn vị trí giao hàng</h3>
                {deliveryDistance !== null && (
                  <strong>{deliveryDistance.toFixed(1)} km</strong>
                )}
              </div>
              <div className="delivery-mode-options">
                {defaultAddress && (
                  <button
                    type="button"
                    className={`delivery-mode-card ${deliveryMode === "default" ? "active" : ""}`}
                    onClick={useDefaultAddress}
                  >
                    <span className="delivery-mode-radio" />
                    <span className="delivery-mode-copy">
                      <strong>🏠 Địa chỉ mặc định</strong>
                      <small>{defaultAddress.address}</small>
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className={`delivery-mode-card ${deliveryMode === "new" ? "active" : ""}`}
                  onClick={() => {
                    setDeliveryMode("new");
                    setAddressVerified(false);
                    setAddressError("Hãy tìm địa chỉ hoặc chọn vị trí mới trên bản đồ.");
                  }}
                >
                  <span className="delivery-mode-radio" />
                  <span className="delivery-mode-copy">
                    <strong>📍 Địa chỉ giao hàng mới</strong>
                    <small>Tìm địa chỉ, dùng vị trí hiện tại hoặc chọn trên bản đồ</small>
                  </span>
                </button>
              </div>
              <DeliveryMap
                value={deliveryLocation}
                onChange={handleDeliveryLocationChange}
                restaurantLocation={restaurantLocation}
              />
              {deliveryDistance !== null && (
                <div className="delivery-distance-summary">
                  <span>
                    <small>Vị trí giao đã chọn</small>
                    <strong>{deliveryLocation.address || data.address}</strong>
                  </span>
                  <b>
                    Cách {restaurantLocation?.name || "quán"} {deliveryDistance.toFixed(1)} km
                    · phí {deliveryFee.toLocaleString()}đ
                  </b>
                </div>
              )}
            </div>

            {/* Ô NHẬP GHI CHÚ */}
            <div
              className="info-group full-width"
              style={{ marginTop: "16px" }}
            >
              <label>📝 Ghi chú cho người bán (tùy chọn)</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Giao giờ hành chính, thêm ớt, không có hành, gọi trước khi giao..."
                rows="3"
                style={{
                  width: "100%",
                  padding: "12px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  resize: "vertical",
                  fontFamily: "inherit",
                }}
              />
            </div>

            {!data.address && (
              <p className="warning-message">
                ⚠️ Bạn chưa cập nhật địa chỉ. Vui lòng cập nhật trong{" "}
                <a href="/profile">Trang cá nhân</a> hoặc sửa bên trên!
              </p>
            )}
          </div>

          <div className="order-card">
            <h2 className="card-title">💳 Phương thức thanh toán</h2>
            <div className="payment-options">
              {/* COD */}
              <button
                type="button"
                className={`payment-item ${paymentMethod === "cod" ? "active" : ""}`}
                onClick={() => selectPaymentMethod("cod")}
                aria-pressed={paymentMethod === "cod"}
              >
                <div className="radio-circle"></div>
                <span className="provider-mark cod-mark" aria-hidden="true">
                  💵
                </span>
                <span className="payment-option-copy">
                  <strong>Thanh toán khi nhận hàng</strong>
                  <small>Tiền mặt khi nhận đơn (COD)</small>
                </span>
              </button>

              <button
                type="button"
                className={`payment-item ${paymentMethod === "momo" ? "active" : ""}`}
                onClick={() => selectPaymentMethod("momo")}
                aria-pressed={paymentMethod === "momo"}
              >
                <div className="radio-circle"></div>
                <span className="provider-mark momo-mark" aria-hidden="true">
                  <img src={momoLogo} alt="" />
                </span>
                <span className="payment-option-copy">
                  <strong>MoMo</strong>
                  <small>QR xem thông tin</small>
                </span>
              </button>

              <button
                type="button"
                className={`payment-item ${paymentMethod === "zalopay" ? "active" : ""}`}
                onClick={() => selectPaymentMethod("zalopay")}
                aria-pressed={paymentMethod === "zalopay"}
              >
                <div className="radio-circle"></div>
                <span className="provider-mark zalopay-mark" aria-hidden="true">
                  ZP
                </span>
                <span className="payment-option-copy">
                  <strong>ZaloPay</strong>
                  <small>QR xem thông tin</small>
                </span>
              </button>

              <button
                type="button"
                className={`payment-item ${paymentMethod === "vnpay" ? "active" : ""}`}
                onClick={() => selectPaymentMethod("vnpay")}
                aria-pressed={paymentMethod === "vnpay"}
              >
                <div className="radio-circle"></div>
                <span className="provider-mark vnpay-mark" aria-hidden="true">
                  <span>V</span>NPAY
                </span>
                <span className="payment-option-copy">
                  <strong>VNPAY</strong>
                  <small>QR xem thông tin</small>
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* BÊN PHẢI: TỔNG KẾT ĐƠN HÀNG */}
        <div className="order-right">
          <div className="order-summary-card">
            <h2>🛒 Tóm tắt đơn hàng</h2>
            <div className="summary-details">
              <div className="summary-row">
                <p>Tạm tính</p>
                <p>{getTotalCartAmount().toLocaleString()}đ</p>
              </div>
              <div className="summary-row">
                <p>📦 Phí giao hàng</p>
                <p>{deliveryFee.toLocaleString()}đ</p>
              </div>
              {deliveryDistance !== null && (
                <div className="summary-row delivery-distance-row">
                  <p>🗺️ Khoảng cách</p>
                  <p>{deliveryDistance.toFixed(1)} km</p>
                </div>
              )}
              {discount > 0 && (
                <div className="summary-row discount">
                  <p>🎉 Giảm giá ({discount}%)</p>
                  <p>
                    -
                    {Math.round(
                      (getTotalCartAmount() * discount) / 100,
                    ).toLocaleString()}
                    đ
                  </p>
                </div>
              )}
              <hr />
              <div className="summary-row total">
                <b>Tổng cộng</b>
                <b>
                  {(getTotalCartAmount() === 0
                    ? 0
                    : Math.round(getTotalCartAmount() * (1 - discount / 100)) +
                      deliveryFee
                  ).toLocaleString()}
                  đ
                </b>
              </div>
            </div>
            <button
              className="place-order-btn"
              type="submit"
              disabled={
                loading ||
                !deliveryMode ||
                !data.address ||
                !addressVerified ||
                !deliveryLocation.lat ||
                !deliveryLocation.lng
              }
            >
              {loading ? (
                <div className="spinner"></div>
              ) : (
                "✅ XÁC NHẬN ĐẶT HÀNG"
              )}
            </button>
            {!data.address && (
              <p className="error-message">⚠️ Vui lòng đăng nhập!</p>
            )}
            {paymentError && !showQrModal && (
              <p className="error-message" role="alert">
                {paymentError}
              </p>
            )}
          </div>
        </div>
      </form>

      {/* QR modal hiển thị QR sandbox hoặc QR thông tin đơn hàng */}
      {showQrModal && (
        <div className="qr-modal-overlay">
          <div className="qr-modal">
            <button
              className="qr-close"
              onClick={() => setShowQrModal(false)}
              aria-label="Đóng mã QR"
            >
              ✕
            </button>
            <h3>
              {qrProvider === "momo"
                ? "Mã QR MoMo"
                : qrProvider === "zalopay"
                  ? "Mã QR ZaloPay"
                  : "Mã QR VNPAY"}
            </h3>
            <div className="qr-code">
              <QRCodeSVG
                value={qrCodeValue}
                size={240}
                level="M"
                includeMargin
                aria-label={`Mã QR xem thông tin đơn hàng ${qrProvider}`}
              />
            </div>
            <div className="qr-amount">
              <span>Số tiền cần thanh toán</span>
              <strong>{pendingOrderAmount.toLocaleString("vi-VN")}₫</strong>
            </div>
            <p className="qr-preview-note">
              Mã QR chỉ hiển thị thông tin và số tiền đơn hàng, chưa thực hiện
              thanh toán thật.
            </p>
            <button
              className="qr-dismiss"
              onClick={() => setShowQrModal(false)}
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Order;
