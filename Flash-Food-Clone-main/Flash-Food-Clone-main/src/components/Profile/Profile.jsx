import { useCallback, useContext, useState, useEffect, useRef } from "react";
import "./Profile.scss";
import { StoreContext } from "../../context/StoreContext";
import { assets } from "../../assets/assets";
import axios from "axios";
import {
  formatVietnameseAddress,
  hasStreetAddressParts,
  isCoordinateAddress,
} from "../../utils/address";

const fetchWithTimeout = async (url, options = {}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
};

const loadLeaflet = () => {
  if (window.L) return Promise.resolve(window.L);
  if (!document.querySelector('link[data-profile-map]')) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    css.dataset.profileMap = "true";
    document.head.appendChild(css);
  }
  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector("script[data-profile-map]");
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(window.L), { once: true });
      existingScript.addEventListener(
        "error",
        () => reject(new Error("Không thể tải bản đồ")),
        { once: true },
      );
      return;
    }
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.dataset.profileMap = "true";
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error("Không thể tải bản đồ"));
    document.body.appendChild(script);
  });
};

const searchAddressSuggestions = async (query) => {
  let photonSuggestions = [];
  try {
    const photonResponse = await fetchWithTimeout(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lang=vi`,
    );
    if (!photonResponse.ok) throw new Error("Photon search failed");
    const photonResult = await photonResponse.json();
    photonSuggestions = (photonResult.features || [])
      .map((feature, index) => {
        const properties = feature.properties || {};
        const coordinates = feature.geometry?.coordinates;
        if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
        return {
          place_id: properties.osm_id || `${coordinates.join("-")}-${index}`,
          lat: String(coordinates[1]),
          lon: String(coordinates[0]),
          display_name:
            formatVietnameseAddress(properties) ||
            [properties.name, properties.city, properties.country]
              .filter(Boolean)
              .join(", "),
        };
      })
      .filter((suggestion) => suggestion?.display_name);
  } catch (error) {
    console.warn("Photon không tìm được địa chỉ, chuyển sang Nominatim:", error.message);
  }
  if (photonSuggestions.length) return photonSuggestions;

  const nominatimResponse = await fetchWithTimeout(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query)}`,
    { headers: { "Accept-Language": "vi" } },
  );
  if (!nominatimResponse.ok) throw new Error("Không thể tìm địa chỉ");
  const nominatimResults = await nominatimResponse.json();
  return nominatimResults.map((result) => ({
    ...result,
    display_name:
      formatVietnameseAddress(result.address) || result.display_name,
  }));
};

const reverseGeocodeAddress = async ({ lat, lng }) => {
  const response = await fetchWithTimeout(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}&zoom=18&accept-language=vi`,
    { headers: { "Accept-Language": "vi" } },
  );
  if (!response.ok) throw new Error("Không thể tra cứu địa chỉ");
  const result = await response.json();
  const addressParts = result.address || {};
  const address = hasStreetAddressParts(addressParts)
    ? formatVietnameseAddress(addressParts)
    : "";
  if (!address) throw new Error("Không tìm thấy số nhà hoặc tên đường");
  return { address, hasHouseNumber: Boolean(result.address?.house_number) };
};

const Profile = () => {
  const {
    setUserName,
    setUserImage,
    getProfileImageUrl,
    url,
    logout,
    isAuthenticated,
  } = useContext(StoreContext);
  const [isEditing, setIsEditing] = useState(false);
  const [image, setImage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState("");
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [addressStatus, setAddressStatus] = useState("");
  const [addressVerified, setAddressVerified] = useState(false);
  const [addressLocation, setAddressLocation] = useState({ lat: null, lng: null });
  const [searchingAddress, setSearchingAddress] = useState(false);
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const addressMarker = useRef(null);
  const suggestionTimer = useRef(null);
  const addressLookupId = useRef(0);
  const initialLocationRef = useRef(null);

  const [userData, setUserData] = useState({
    name: "",
    email: "",
    phone: "",
    secondaryPhone: "",
    gender: "Nam",
    dob: "",
    address: "",
    latitude: null,
    longitude: null,
    password: "",
  });

  const [imagePreview, setImagePreview] = useState(assets.profile_icon);
  initialLocationRef.current = {
    latitude: userData.latitude,
    longitude: userData.longitude,
  };

  const fetchUserData = useCallback(async (showErrorAlert = false) => {
    if (!isAuthenticated) return;
    setFetchLoading(true);
    setError(null);

    try {
      const response = await axios.get(url + "/api/user/profile", {
        withCredentials: true,
      });

      if (response.data.success) {
        const user = response.data.user;
        const latitude = Number(user.latitude);
        const longitude = Number(user.longitude);
        const hasCoordinates =
          user.latitude !== null &&
          user.latitude !== undefined &&
          user.longitude !== null &&
          user.longitude !== undefined &&
          Number.isFinite(latitude) &&
          Number.isFinite(longitude) &&
          latitude !== 0 &&
          longitude !== 0;
        const addressNeedsRepair = hasCoordinates && isCoordinateAddress(user.address);
        let address = user.address || "";
        let addressHasHouseNumber = false;

        if (addressNeedsRepair) {
          try {
            const resolved = await reverseGeocodeAddress({ lat: latitude, lng: longitude });
            address = resolved.address;
            addressHasHouseNumber = resolved.hasHouseNumber;
          } catch (lookupError) {
            console.error("Không thể khôi phục địa chỉ từ tọa độ đã lưu:", lookupError);
            address = "";
          }
        }

        setUserData({
          name: user.name || "",
          email: user.email || "",
          phone: user.phone || "",
          secondaryPhone: user.secondaryPhone || "",
          gender: user.gender || "Nam",
          dob: user.dob || "",
          address,
          latitude: hasCoordinates ? latitude : null,
          longitude: hasCoordinates ? longitude : null,
          password: "",
        });
        if (hasCoordinates) {
          setAddressLocation({
            lat: latitude,
            lng: longitude,
          });
          setAddressVerified(Boolean(address));
          setAddressStatus(
            addressNeedsRepair
              ? address
                ? addressHasHouseNumber
                  ? "Đã khôi phục địa chỉ số nhà, đường và khu vực từ tọa độ đã lưu."
                  : "Đã khôi phục tên đường và khu vực. Bản đồ không có số nhà; vui lòng bổ sung nếu cần."
                : "Địa chỉ cũ chỉ có tọa độ. Hãy chọn lại vị trí hoặc nhập số nhà, đường, phường."
              : address
                ? "Địa chỉ hiện tại đã được xác nhận."
                : "",
          );
        } else {
          setAddressLocation({ lat: null, lng: null });
          setAddressVerified(false);
          setAddressStatus("");
        }

        if (user.name) setUserName(user.name);

        if (user.image) {
          const fullImageUrl = getProfileImageUrl(user.image);
          setImagePreview(fullImageUrl);
          setUserImage(fullImageUrl);
        } else {
          setUserImage("");
          setImagePreview(assets.profile_icon);
        }
      }
    } catch (error) {
      console.error("❌ Lỗi khi lấy thông tin user:", error);

      if (error.response?.status === 401) {
        if (showErrorAlert) {
          alert("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại!");
        }
        logout();
      } else {
        setError("Không thể tải thông tin người dùng");
        if (showErrorAlert) {
          alert("Không thể tải thông tin người dùng. Vui lòng thử lại!");
        }
      }
    } finally {
      setFetchLoading(false);
    }
  }, [
    getProfileImageUrl,
    isAuthenticated,
    logout,
    setUserImage,
    setUserName,
    url,
  ]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchUserData(false);
    } else {
      setFetchLoading(false);
    }
  }, [fetchUserData, isAuthenticated]);

  const handleInputChange = (e) => {
    setUserData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (successMessage) setSuccessMessage("");
    if (error) setError(null);
    if (e.target.name === "address") {
      const lookupId = ++addressLookupId.current;
      setAddressVerified(false);
      setAddressStatus("");
      setAddressLocation({ lat: null, lng: null });
      setAddressSuggestions([]);

      clearTimeout(suggestionTimer.current);
      const query = e.target.value.trim();
      if (query.length < 3) {
        setSearchingAddress(false);
        return;
      }
      suggestionTimer.current = setTimeout(async () => {
        setSearchingAddress(true);
        try {
          const results = await searchAddressSuggestions(query);
          if (lookupId !== addressLookupId.current) return;
          setAddressSuggestions(results);
          setAddressStatus(
            results.length ? "" : "Không tìm thấy địa chỉ phù hợp. Hãy thử nhập tên đường và phường.",
          );
        } catch (lookupError) {
          if (lookupId !== addressLookupId.current) return;
          setAddressSuggestions([]);
          setAddressStatus(
            lookupError.name === "AbortError"
              ? "Tìm địa chỉ quá thời gian. Vui lòng thử lại."
              : "Không thể tìm địa chỉ lúc này. Vui lòng thử lại.",
          );
        } finally {
          if (lookupId === addressLookupId.current) {
            setSearchingAddress(false);
          }
        }
      }, 450);
    }
  };

  const searchAddressOnMap = async (event) => {
    event.preventDefault();
    const query = userData.address.trim();
    if (query.length < 3) {
      setAddressStatus("Nhập ít nhất 3 ký tự để tìm địa chỉ.");
      return;
    }

    const lookupId = ++addressLookupId.current;
    clearTimeout(suggestionTimer.current);
    setSearchingAddress(true);
    setAddressVerified(false);
    setAddressLocation({ lat: null, lng: null });
    setAddressStatus("Đang tìm địa chỉ...");
    try {
      const results = await searchAddressSuggestions(query);
      if (lookupId !== addressLookupId.current) return;
      setAddressSuggestions(results);
      if (!results.length) {
        setAddressStatus("Không tìm thấy địa chỉ. Thử nhập thêm phường hoặc quận.");
      } else if (results.length === 1) {
        selectAddressSuggestion(results[0]);
      } else {
        setAddressStatus("Chọn một địa chỉ trong danh sách để ghim lên bản đồ.");
      }
    } catch (lookupError) {
      if (lookupId !== addressLookupId.current) return;
      setAddressStatus(
        lookupError.name === "AbortError"
          ? "Tìm địa chỉ quá thời gian. Vui lòng thử lại."
          : "Không thể tìm địa chỉ lúc này. Vui lòng thử lại.",
      );
    } finally {
      if (lookupId === addressLookupId.current) {
        setSearchingAddress(false);
      }
    }
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setImage(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  useEffect(() => {
    if (!isEditing) return;

    let cancelled = false;
    let mapSizeTimer;
    loadLeaflet().then((L) => {
      if (cancelled || !mapRef.current || mapInstance.current) return;

      const initialLocation = initialLocationRef.current;
      const hasLocation =
        initialLocation.latitude !== null &&
        initialLocation.latitude !== undefined &&
        initialLocation.longitude !== null &&
        initialLocation.longitude !== undefined &&
        Number.isFinite(Number(initialLocation.latitude)) &&
        Number.isFinite(Number(initialLocation.longitude));
      const initial = hasLocation
        ? [Number(initialLocation.latitude), Number(initialLocation.longitude)]
        : [10.7769, 106.7009];

      const map = L.map(mapRef.current).setView(initial, hasLocation ? 16 : 13);
      mapInstance.current = map;
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      if (hasLocation) {
        addressMarker.current = L.marker(initial).addTo(map);
      }
      mapSizeTimer = setTimeout(() => map.invalidateSize(), 100);

      map.on("click", async (event) => {
        const selected = { lat: event.latlng.lat, lng: event.latlng.lng };
        const requestId = ++addressLookupId.current;
        setAddressLocation(selected);
        setAddressVerified(false);
        setAddressSuggestions([]);
        setAddressStatus("Đang tra cứu số nhà, đường và phường...");
        setUserData((current) => ({
          ...current,
          latitude: selected.lat,
          longitude: selected.lng,
          address: "",
        }));

        if (addressMarker.current) {
          addressMarker.current.setLatLng(event.latlng);
        } else {
          addressMarker.current = L.marker(event.latlng).addTo(map);
        }

        try {
          const result = await reverseGeocodeAddress(selected);
          if (requestId !== addressLookupId.current) return;
          setUserData((current) => ({ ...current, address: result.address }));
          setAddressVerified(true);
          setAddressStatus(
            result.hasHouseNumber
              ? "Đã tìm thấy số nhà, đường và khu vực."
              : "Đã tìm thấy đường và khu vực, nhưng bản đồ không có số nhà. Vui lòng bổ sung số nhà nếu cần.",
          );
          return;
        } catch {
          // Try Photon if Nominatim has no house or street data.
        }

        try {
          const response = await fetchWithTimeout(
            `https://photon.komoot.io/reverse?lon=${selected.lng}&lat=${selected.lat}&lang=vi`,
          );
          if (response.ok) {
            const result = await response.json();
            const properties = result?.features?.[0]?.properties;
            const address = hasStreetAddressParts(properties)
              ? formatVietnameseAddress(properties)
              : "";
            if (requestId !== addressLookupId.current) return;
            if (address) {
              setUserData((current) => ({ ...current, address }));
              setAddressVerified(true);
              setAddressStatus(
                properties.housenumber
                  ? "Đã tìm thấy số nhà, đường và khu vực."
                  : "Đã tìm thấy đường và khu vực, nhưng bản đồ không có số nhà. Vui lòng bổ sung số nhà nếu cần.",
              );
              return;
            }
          }
        } catch {
          // Show the lookup failure below.
        }

        if (requestId !== addressLookupId.current) return;
        setAddressVerified(false);
        setAddressStatus("Không tìm thấy số nhà hoặc tên đường tại điểm này. Hãy chọn gần đường hơn hoặc nhập địa chỉ cụ thể.");
      });
    }).catch((error) => setAddressStatus(error.message));

    return () => {
      cancelled = true;
      clearTimeout(mapSizeTimer);
      addressLookupId.current += 1;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
        addressMarker.current = null;
      }
    };
  }, [isEditing]);

  const selectAddressSuggestion = (suggestion) => {
    const selected = {
      lat: Number(suggestion.lat),
      lng: Number(suggestion.lon),
    };
    setUserData((current) => ({
      ...current,
      address: suggestion.display_name,
      latitude: selected.lat,
      longitude: selected.lng,
    }));
    setAddressLocation(selected);
    setAddressVerified(true);
    setAddressStatus("Địa chỉ đã được xác nhận.");
    setAddressSuggestions([]);

    if (mapInstance.current && window.L) {
      const position = window.L.latLng(selected.lat, selected.lng);
      mapInstance.current.setView(position, 16);
      if (addressMarker.current) {
        addressMarker.current.setLatLng(position);
      } else {
        addressMarker.current = window.L.marker(position).addTo(mapInstance.current);
      }
    }
  };

  const handleSave = async () => {
    if (!isAuthenticated) {
      alert("Vui lòng đăng nhập lại!");
      return;
    }
    if (
      !addressVerified ||
      !userData.address.trim() ||
      !Number.isFinite(addressLocation.lat) ||
      !Number.isFinite(addressLocation.lng)
    ) {
      setAddressStatus("Vui lòng nhập địa chỉ và chọn một gợi ý hoặc vị trí trên bản đồ.");
      setError("❌ Địa chỉ chưa được xác nhận");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMessage("");

    try {
      const formData = new FormData();
      formData.append("name", userData.name);
      formData.append("email", userData.email);
      formData.append("phone", userData.phone);
      formData.append("secondaryPhone", userData.secondaryPhone);
      formData.append("gender", userData.gender);
      formData.append("dob", userData.dob);
      formData.append("address", userData.address);
      formData.append("latitude", String(addressLocation.lat));
      formData.append("longitude", String(addressLocation.lng));

      if (userData.password) formData.append("password", userData.password);
      if (image) formData.append("image", image);

      const response = await axios.post(url + "/api/user/update", formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (response.data.success) {
        // Fetch lại toàn bộ profile để lấy dữ liệu mới nhất
        const profileResponse = await axios.get(url + "/api/user/profile", {
          withCredentials: true,
        });

        if (profileResponse.data.success) {
          const user = profileResponse.data.user;

          // Cập nhật context (quan trọng cho Navbar)
          setUserName(user.name);
          if (user.image) {
            const imageUrl = getProfileImageUrl(user.image);
            setUserImage(imageUrl);
            setImagePreview(imageUrl);
          } else {
            setUserImage("");
            setImagePreview(assets.profile_icon);
          }

          // Cập nhật state local
          setUserData({
            name: user.name || "",
            email: user.email || "",
            phone: user.phone || "",
            secondaryPhone: user.secondaryPhone || "",
            gender: user.gender || "Nam",
            dob: user.dob || "",
            address: user.address || "",
            latitude: user.latitude ?? null,
            longitude: user.longitude ?? null,
            password: "",
          });
          if (Number.isFinite(Number(user.latitude)) && Number.isFinite(Number(user.longitude))) {
            setAddressLocation({ lat: Number(user.latitude), lng: Number(user.longitude) });
            setAddressVerified(Boolean(user.address));
          }
        }

        setIsEditing(false);
        setImage(false);
        setSuccessMessage("✅ Cập nhật thông tin thành công!");

        setTimeout(() => {
          setSuccessMessage("");
        }, 3000);
      } else {
        setError("❌ " + (response.data.message || "Cập nhật thất bại"));
      }
    } catch (error) {
      console.error("❌ Lỗi khi update:", error);

      if (error.code === "ECONNABORTED") {
        setError("❌ Kết nối quá thời gian, vui lòng thử lại!");
      } else if (error.message === "Network Error") {
        setError("❌ Không thể kết nối đến server. Vui lòng kiểm tra backend!");
      } else if (error.response?.status === 401) {
        setError("❌ Phiên đăng nhập hết hạn, vui lòng đăng nhập lại!");
        setTimeout(() => logout(), 1500);
      } else {
        setError(
          "❌ " +
            (error.response?.data?.message ||
              error.message ||
              "Lỗi không xác định"),
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return "Chưa cập nhật";
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return "Chưa cập nhật";
      return date.toLocaleDateString("vi-VN");
    } catch {
      return "Chưa cập nhật";
    }
  };

  const displayValue = (value) => {
    if (
      !value ||
      value === "" ||
      value === "Unknown" ||
      value === "Chúa cập nhật"
    ) {
      return "Chưa cập nhật";
    }
    return value;
  };

  if (fetchLoading) {
    return (
      <div className="profile-page">
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Đang tải thông tin...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page">
      <div className="profile-container">
        <div className="profile-header">
          <h2>👤 Cài đặt tài khoản</h2>
          <p>Quản lý thông tin cá nhân của bạn</p>
        </div>

        {successMessage && (
          <div className="success-message">
            <span>✅</span> {successMessage}
          </div>
        )}

        {error && (
          <div className="error-message">
            <span>⚠️</span> {error}
          </div>
        )}

        <div className="profile-details">
          <div className="profile-image">
            <div className="img-wrapper">
              <img src={imagePreview} alt="Avatar" />
              {!isEditing && (
                <div className="avatar-hover">
                  <span>📷</span>
                </div>
              )}
            </div>
            {isEditing && (
              <label htmlFor="image-upload" className="change-img-label">
                📷 Đổi ảnh đại diện
                <input
                  type="file"
                  id="image-upload"
                  hidden
                  onChange={handleImageChange}
                  accept="image/*"
                />
              </label>
            )}
          </div>

          <div className="profile-info">
            <div className="info-grid">
              <div className="info-group">
                <label>👤 Họ và tên</label>
                {isEditing ? (
                  <input
                    type="text"
                    name="name"
                    value={userData.name}
                    onChange={handleInputChange}
                    placeholder="Nhập họ tên"
                  />
                ) : (
                  <p>{displayValue(userData.name)}</p>
                )}
              </div>

              <div className="info-group">
                <label>📧 Email</label>
                {isEditing ? (
                  <input
                    type="email"
                    name="email"
                    value={userData.email}
                    onChange={handleInputChange}
                    placeholder="Nhập email"
                  />
                ) : (
                  <p>{displayValue(userData.email)}</p>
                )}
              </div>

              <div className="info-group">
                <label>📞 Số điện thoại</label>
                {isEditing ? (
                  <input
                    type="tel"
                    name="phone"
                    value={userData.phone}
                    onChange={handleInputChange}
                    placeholder="Nhập số điện thoại"
                  />
                ) : (
                  <p>{displayValue(userData.phone)}</p>
                )}
              </div>

              <div className="info-group">
                <label>📱 SĐT dự phòng</label>
                {isEditing ? (
                  <input
                    type="tel"
                    name="secondaryPhone"
                    value={userData.secondaryPhone}
                    onChange={handleInputChange}
                    placeholder="Nhập SĐT dự phòng"
                  />
                ) : (
                  <p>{displayValue(userData.secondaryPhone)}</p>
                )}
              </div>

              <div className="info-group">
                <label>⚥ Giới tính</label>
                {isEditing ? (
                  <select
                    name="gender"
                    value={userData.gender}
                    onChange={handleInputChange}
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                    <option value="Khác">Khác</option>
                  </select>
                ) : (
                  <p>{displayValue(userData.gender)}</p>
                )}
              </div>

              <div className="info-group">
                <label>🎂 Ngày sinh</label>
                {isEditing ? (
                  <input
                    type="date"
                    name="dob"
                    value={userData.dob}
                    onChange={handleInputChange}
                  />
                ) : (
                  <p>{formatDate(userData.dob)}</p>
                )}
              </div>

              <div className="info-group full-width">
                <label>📍 Địa chỉ hiện tại</label>
                {isEditing ? (
                  <div className="profile-address-picker">
                    <form
                      className="profile-address-search"
                      onSubmit={searchAddressOnMap}
                    >
                      <input
                        type="text"
                        name="address"
                        value={userData.address}
                        onChange={handleInputChange}
                        placeholder="Nhập số nhà, tên đường, phường, quận..."
                        autoComplete="off"
                      />
                      <button type="submit" disabled={searchingAddress}>
                        {searchingAddress ? "Đang tìm..." : "Tìm"}
                      </button>
                    </form>
                    {addressSuggestions.length > 0 && (
                      <div className="address-suggestions">
                        {addressSuggestions.map((suggestion) => (
                          <button
                            type="button"
                            key={suggestion.place_id}
                            onClick={() => selectAddressSuggestion(suggestion)}
                          >
                            <span>📍</span>
                            <span>{suggestion.display_name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div ref={mapRef} className="profile-address-map" />
                    {addressStatus && (
                      <p className={addressVerified ? "profile-address-status verified" : "profile-address-status"}>
                        {addressStatus}
                      </p>
                    )}
                  </div>
                ) : (
                  <p>{displayValue(userData.address)}</p>
                )}
              </div>

              {isEditing && (
                <div className="info-group full-width">
                  <label>🔒 Mật khẩu mới (để trống nếu không đổi)</label>
                  <input
                    type="password"
                    name="password"
                    placeholder="••••••••"
                    value={userData.password}
                    onChange={handleInputChange}
                  />
                </div>
              )}
            </div>

            <div className="button-group">
              {isEditing ? (
                <>
                  <button
                    className="save-btn"
                    onClick={handleSave}
                    disabled={loading}
                  >
                    {loading ? (
                      <span className="spinner-small"></span>
                    ) : (
                      "💾 Lưu thay đổi"
                    )}
                  </button>
                  <button
                    className="cancel-btn"
                    onClick={() => {
                      setIsEditing(false);
                      fetchUserData(false);
                      setImage(false);
                      setError(null);
                      setSuccessMessage("");
                    }}
                    disabled={loading}
                  >
                    ❌ Quay lại xem thông tin
                  </button>
                </>
              ) : (
                <button className="edit-btn" onClick={() => setIsEditing(true)}>
                  ✏️ Chỉnh sửa thông tin cá nhân
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
