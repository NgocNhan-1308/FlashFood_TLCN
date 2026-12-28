import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { StoreContext } from "./StoreContext.jsx";

const StoreContextProvider = (props) => {
  const [food_list, setFoodList] = useState([]);
  const [categories, setCategories] = useState([]);
  const [cartItems, setCartItems] = useState({});
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userName, setUserName] = useState("");
  const [userImage, setUserImage] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [userId, setUserId] = useState(null);
  const [token, setToken] = useState(null);
  const [promoCode, setPromoCode] = useState("");
  const [discount, setDiscount] = useState(0);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("All");

  const url = import.meta.env.VITE_API_URL || "http://localhost:4000";
  axios.defaults.withCredentials = true;
  axios.defaults.headers.common["Content-Type"] = "application/json";

  const getImageUrl = useCallback((imagePath) => {
    if (!imagePath) return "";
    if (imagePath.startsWith("http")) return imagePath;
    const cleanUrl = url.endsWith("/") ? url.slice(0, -1) : url;
    const cleanPath = imagePath.startsWith("/") ? imagePath : `/${imagePath}`;
    return `${cleanUrl}${cleanPath}`;
  }, [url]);

  const getProfileImageUrl = useCallback((imagePath) => {
    if (!imagePath || imagePath === "undefined" || imagePath === "null") return "";
    if (/^https?:\/\//i.test(imagePath)) return imagePath;

    const cleanUrl = url.endsWith("/") ? url.slice(0, -1) : url;
    const cleanPath = imagePath.replace(/^\/+/, "");
    const imagePathWithDirectory =
      cleanPath.startsWith("images/") || cleanPath.startsWith("uploads/")
        ? cleanPath
        : `images/${cleanPath}`;

    return `${cleanUrl}/${imagePathWithDirectory}`;
  }, [url]);

  const fetchFoodList = useCallback(async () => {
    try {
      const [foodRes, catRes] = await Promise.all([
        axios.get(`${url}/api/food/list`),
        axios.get(`${url}/api/category/list`),
      ]);

      let rawCategories = [];
      if (catRes.data.success) {
        rawCategories = catRes.data.categories || catRes.data.data || catRes.data || [];
        setCategories(rawCategories);
      }

      if (foodRes.data.success) {
        const foodsData = foodRes.data.foods || foodRes.data.data || [];

        const foods = foodsData.map((food) => {
          const catObj = food.category;
          let finalCategoryId = "";
          let finalCategoryName = "";

          if (typeof catObj === "object" && catObj !== null) {
            finalCategoryId = String(catObj._id);
            finalCategoryName = catObj.name;
          } else if (typeof catObj === "string") {
            const matchedCat = rawCategories.find(
              (c) => String(c._id) === catObj || c.name.toLowerCase() === catObj.toLowerCase()
            );
            if (matchedCat) {
              finalCategoryId = String(matchedCat._id);
              finalCategoryName = matchedCat.name;
            } else {
              finalCategoryId = catObj;
              finalCategoryName = "Chưa phân loại";
            }
          }

          return {
            ...food,
            image: getImageUrl(food.image),
            categoryId: finalCategoryId || "default-cat",
            categoryName: finalCategoryName || "Chưa phân loại"
          };
        });

        setFoodList(foods);
      }
    } catch (error) {
      console.error("Lỗi fetch data:", error);
    }
  }, [getImageUrl, url]);

  const saveAuthSession = useCallback((user, authToken) => {
    setIsAuthenticated(true);
    setUserId(user.id || user._id || user.userId || null);
    setUserName(user.name || "");
    setUserImage(getProfileImageUrl(user.image));
    setIsAdmin(Boolean(user.isAdmin));
    setToken(authToken || null);

    if (authToken) localStorage.setItem("token", authToken);
    localStorage.setItem("isAdmin", String(Boolean(user.isAdmin)));
    localStorage.setItem("userName", user.name || "");
    localStorage.setItem("userImage", user.image || "");
  }, [getProfileImageUrl]);

  const clearAuthSession = useCallback(() => {
    setIsAuthenticated(false);
    setUserId(null);
    setUserName("");
    setUserImage("");
    setIsAdmin(false);
    setToken(null);
    localStorage.removeItem("token");
    localStorage.removeItem("isAdmin");
    localStorage.removeItem("userName");
    localStorage.removeItem("userImage");
  }, []);

  const checkAuthStatus = useCallback(async () => {
    const savedToken = localStorage.getItem("token");
    try {
      const response = await axios.get(`${url}/api/user/check-auth`, {
        headers: savedToken ? { token: savedToken } : {},
      });

      if (response.data.success && response.data.user) {
        saveAuthSession(response.data.user, response.data.token || savedToken);
      } else {
        clearAuthSession();
      }
    } catch (error) {
      clearAuthSession();
      if (error.response?.status !== 401) {
        console.error("Lỗi kiểm tra đăng nhập:", error);
      }
    } finally {
      setAuthLoading(false);
      setLoading(false);
    }
  }, [clearAuthSession, saveAuthSession, url]);

  const login = async (email, password) => {
    try {
      const response = await axios.post(`${url}/api/user/login`, {
        email: email.trim().toLowerCase(),
        password,
      });
      const result = response.data;

      if (!result.success) {
        return { success: false, message: result.message };
      }

      saveAuthSession(
        {
          id: result.userId,
          name: result.name,
          image: result.image,
          isAdmin: result.isAdmin,
        },
        result.token,
      );
      return { success: true, ...result };
    } catch (error) {
      console.error("Lỗi đăng nhập:", error);
      return {
        success: false,
        message:
          error.response?.data?.message ||
          "Không thể kết nối máy chủ. Vui lòng thử lại.",
      };
    }
  };

  const logout = useCallback(async () => {
    const savedToken = token || localStorage.getItem("token");
    try {
      await axios.post(
        `${url}/api/user/logout`,
        {},
        { headers: savedToken ? { token: savedToken } : {} },
      );
    } catch (error) {
      console.error("Lỗi đăng xuất:", error);
    } finally {
      clearAuthSession();
    }
  }, [clearAuthSession, token, url]);
  const addToCart = (itemId, quantity = 1) => {
    const amount = Math.floor(Number(quantity));
    if (!Number.isFinite(amount) || amount < 1) return;
    setCartItems((prev) => ({
      ...prev,
      [itemId]: (prev[itemId] || 0) + amount,
    }));
  };
  const removeFromCart = (itemId) => { setCartItems((prev) => { const newCart = { ...prev }; if (newCart[itemId] > 1) newCart[itemId] -= 1; else delete newCart[itemId]; return newCart; }); };
  const getTotalCartItems = () => { let total = 0; for (const item in cartItems) { if (cartItems[item] > 0) total += cartItems[item]; } return total; };
  const getTotalCartAmount = () => { let total = 0; for (const item in cartItems) { if (cartItems[item] > 0) { let info = food_list.find(p => String(p._id) === String(item)); if (info) total += info.price * cartItems[item]; } } return Math.max(0, total - discount); };

  useEffect(() => {
    const init = async () => { await fetchFoodList(); await checkAuthStatus(); };
    init();
  }, [checkAuthStatus, fetchFoodList]);

  const contextValue = {
    food_list, categories, cartItems, setCartItems, addToCart, removeFromCart, getTotalCartAmount, getTotalCartItems, url,
    isAuthenticated, userName, setUserName, userImage, setUserImage, isAdmin, userId, token, login, logout, promoCode, setPromoCode, discount, setDiscount, search, setSearch, getImageUrl, getProfileImageUrl, selectedCategory, setSelectedCategory, loading, authLoading,
  };

  return <StoreContext.Provider value={contextValue}>{props.children}</StoreContext.Provider>;
};

StoreContextProvider.propTypes = {
  children: PropTypes.node,
};

export default StoreContextProvider;