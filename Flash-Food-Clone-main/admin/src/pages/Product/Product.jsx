import React, { useState, useEffect, useCallback } from "react";
import "./Product.scss";
import axios from "axios";
import { toast } from "react-toastify";
import getImageUrl from "../../utils/imageUrl";


const Product = ({ url }) => {
  const [list, setList] = useState([]);
  const [categories, setCategories] = useState([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [image, setImage] = useState(null);
  const [currentImage, setCurrentImage] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState({
    name: "",
    description: "",
    address: "",
    category: "",
    price: "",
  });

  const getCategoryId = (category) =>
    typeof category === "object" && category !== null
      ? String(category._id || category.id || "")
      : String(category || "");

  const getCategoryName = (category) =>
    typeof category === "object" && category !== null
      ? category.name || ""
      : String(category || "");

  // Filter products
  const filteredProducts = list.filter((product) => {
    const matchesSearch =
      product.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      product.description?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesCategory =
      filterCategory === "all" ||
      getCategoryId(product.category) === filterCategory ||
      getCategoryName(product.category) === filterCategory;

    return matchesSearch && matchesCategory;
  });

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentProducts = filteredProducts.slice(
    indexOfFirstItem,
    indexOfLastItem,
  );
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const response = await axios.get(`${url}/api/food/list`, {
        withCredentials: true,
      });
      if (response.data.success) {
        console.log("📦 Danh sách sản phẩm:", response.data.foods);
        setList(response.data.foods);
      } else {
        toast.error("Lỗi khi tải danh sách");
      }
    } catch (error) {
      console.error("Fetch error:", error);
      toast.error("Không thể tải danh sách sản phẩm");
    } finally {
      setLoading(false);
    }
  }, [url]);

  const fetchCategories = useCallback(async () => {
    try {
      const response = await axios.get(`${url}/api/category/list`, {
        withCredentials: true,
      });
      if (response.data.success) {
        setCategories(response.data.categories);
      } else {
        toast.error(response.data.message || "Không thể tải danh mục");
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Không thể tải danh mục");
    }
  }, [url]);

  const removeFood = async (foodId) => {
    if (!window.confirm("Bạn có chắc muốn xóa sản phẩm này?")) return;

    try {
      const response = await axios.post(
        `${url}/api/food/remove`,
        { id: foodId },
        {
          withCredentials: true,
        },
      );
      if (response.data.success) {
        toast.success("Xóa sản phẩm thành công");
        fetchList();
      } else {
        toast.error(response.data.message || "Lỗi khi xóa sản phẩm");
      }
    } catch (error) {
      console.error("Remove error:", error);
      toast.error(error.response?.data?.message || "Lỗi khi xóa sản phẩm");
    }
  };

  const editFood = (item) => {
    setIsEditing(true);
    setEditingId(item._id);
    setData({
      name: item.name,
      description: item.description,
      address: item.address || "",
      category: getCategoryId(item.category),
      price: item.price,
    });
    setCurrentImage(item.image);
    setShowAddForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setIsEditing(false);
    setEditingId(null);
    setData({
      name: "",
      description: "",
      address: "",
      category: "",
      price: "",
    });
    setImage(null);
    setCurrentImage("");
    setShowAddForm(false);
  };

  const onChangeHandler = (e) => {
    setData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const onSubmitHandler = async (e) => {
    e.preventDefault();
    if (!isEditing && !image) {
      toast.error("Vui lòng chọn ảnh sản phẩm!");
      return;
    }

    setSubmitting(true);
    const formData = new FormData();

    if (isEditing) formData.append("id", editingId);
    if (image) formData.append("image", image);
    formData.append("name", data.name);
    formData.append("description", data.description);
    formData.append("address", data.address);
    formData.append("category", data.category);
    formData.append("price", Number(data.price));

    try {
      const endpoint = isEditing
        ? `${url}/api/food/update`
        : `${url}/api/food/add`;
      const response = await axios.post(endpoint, formData, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (response.data.success) {
        toast.success(
          isEditing
            ? "Cập nhật sản phẩm thành công!"
            : "Thêm sản phẩm thành công!",
        );
        setData({
          name: "",
          description: "",
          address: "",
          category: "",
          price: "",
        });
        setImage(null);
        setCurrentImage("");
        setShowAddForm(false);
        setIsEditing(false);
        setEditingId(null);
        fetchList();
      } else {
        toast.error(
          response.data.message || "Có lỗi xảy ra, vui lòng thử lại!",
        );
      }
    } catch (error) {
      console.error("Submit error:", error);
      toast.error(error.response?.data?.message || "Lỗi khi lưu sản phẩm");
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    fetchList();
    fetchCategories();
  }, [fetchList, fetchCategories]);

  return (
    <div className="product-page">
      <div className="product-header">
        <div>
          <h2>📦 Quản Lý Sản Phẩm</h2>
          <p className="subtitle">Thêm, sửa, xóa và quản lý danh sách món ăn</p>
        </div>
        <div className="header-actions">
          <div className="product-count">
            <span>
              📊 Tổng số: <strong>{list.length}</strong> sản phẩm
            </span>
          </div>
          <button
            className={`add-product-btn ${showAddForm ? "active" : ""}`}
            onClick={() => {
              if (isEditing) cancelEdit();
              else setShowAddForm(!showAddForm);
            }}
          >
            {showAddForm ? "✖ Hủy" : "➕ Thêm Sản Phẩm"}
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="toolbar">
        <div className="toolbar-left">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              placeholder="Tìm kiếm sản phẩm..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
          <div className="filter-group">
            <select
              className="filter-dropdown"
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="all">📋 Tất cả danh mục</option>
              {categories.map((cat) => (
                <option key={cat._id} value={cat._id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <button className="toolbar-btn" onClick={fetchList} title="Làm mới">
              🔄
            </button>
          </div>
        </div>
        <div className="toolbar-right">
          <div className="pagination-info">
            {filteredProducts.length > 0
              ? `${indexOfFirstItem + 1}-${Math.min(indexOfLastItem, filteredProducts.length)} / ${filteredProducts.length}`
              : "0 / 0"}
          </div>
          <button
            className="toolbar-btn"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
          >
            ◀
          </button>
          <button
            className="toolbar-btn"
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
          >
            ▶
          </button>
        </div>
      </div>

      {/* Add/Edit Form */}
      {showAddForm && (
        <form className="add-product-form" onSubmit={onSubmitHandler}>
          <h3>
            {isEditing ? "✏️ Chỉnh Sửa Sản Phẩm" : "✨ Thêm Sản Phẩm Mới"}
          </h3>
          <div className="form-grid">
            <div className="form-col image-col">
              <div className="form-group">
                <label>📷 Hình ảnh {!isEditing && "*"}</label>
                <label htmlFor="image" className="image-upload-box">
                  {image || currentImage ? (
                    <img
                      src={
                        image
                          ? URL.createObjectURL(image)
                          : getImageUrl(url, currentImage)
                      }
                      alt="Ảnh xem trước"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src =
                          'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 24 24" fill="none" stroke="%23999" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2"/><circle cx="8.5" cy="8.5" r="2.5"/><path d="M21 15l-5-4-3 3-4-4-5 5"/></svg>';
                      }}
                    />
                  ) : (
                    <div className="upload-placeholder">
                      <span>📸</span>
                      <p>Chọn ảnh sản phẩm</p>
                    </div>
                  )}
                </label>
                <input
                  type="file"
                  id="image"
                  onChange={(e) => setImage(e.target.files[0])}
                  hidden
                  accept="image/*"
                />
              </div>
            </div>
            <div className="form-col info-col">
              <div className="form-group">
                <label>🏷️ Tên sản phẩm *</label>
                <input
                  type="text"
                  name="name"
                  value={data.name}
                  onChange={onChangeHandler}
                  placeholder="Nhập tên sản phẩm"
                  required
                />
              </div>
              <div className="form-group">
                <label>📂 Danh mục *</label>
                <select
                  name="category"
                  value={data.category}
                  onChange={onChangeHandler}
                  required
                >
                  <option value="">Chọn danh mục</option>
                  {categories.map((cat) => (
                    <option key={cat._id} value={cat._id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>💰 Giá bán (VNĐ) *</label>
                <input
                  type="number"
                  name="price"
                  value={data.price}
                  onChange={onChangeHandler}
                  placeholder="0"
                  required
                />
              </div>
              <div className="form-group">
                <label>📝 Mô tả</label>
                <textarea
                  name="description"
                  value={data.description}
                  onChange={onChangeHandler}
                  rows="3"
                  placeholder="Mô tả sản phẩm..."
                ></textarea>
              </div>
              <div className="form-group">
                <label>📍 Địa chỉ cửa hàng</label>
                <input
                  type="text"
                  name="address"
                  value={data.address}
                  onChange={onChangeHandler}
                  placeholder="Nhập địa chỉ của sản phẩm"
                />
              </div>
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="submit-btn" disabled={submitting}>
              {submitting
                ? "Đang xử lý..."
                : isEditing
                  ? "💾 Cập Nhật"
                  : "➕ Thêm Mới"}
            </button>
            <button type="button" className="cancel-btn" onClick={cancelEdit}>
              ❌ Hủy
            </button>
          </div>
        </form>
      )}

      {/* Product Table */}
      <div className="product-table">
        <div className="product-table-format title">
          <b>📷 Hình Ảnh</b>
          <b>🏷️ Tên Sản Phẩm</b>
          <b>📂 Danh Mục</b>
          <b>💰 Giá</b>
          <b>⚙️ Thao Tác</b>
        </div>
        {loading ? (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Đang tải sản phẩm...</p>
          </div>
        ) : currentProducts.length > 0 ? (
          currentProducts.map((item, index) => {
            const imageUrl = getImageUrl(url, item.image);
            return (
              <div key={index} className="product-table-format">
                <img
                  src={imageUrl}
                  alt={item.name}
                  style={{
                    width: "55px",
                    height: "55px",
                    objectFit: "cover",
                    borderRadius: "8px",
                  }}
                  onError={(e) => {
                    console.warn(`⚠️ Không tìm thấy ảnh: ${imageUrl}`);
                    e.target.onerror = null;
                    e.target.src =
                      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="%23999" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2"/><circle cx="8.5" cy="8.5" r="2.5"/><path d="M21 15l-5-4-3 3-4-4-5 5"/></svg>';
                  }}
                />
                <p className="product-name">{item.name}</p>
                <span className="category-badge">
                  {getCategoryName(item.category) || "Chưa phân loại"}
                </span>
                <p className="product-price">{item.price.toLocaleString()}đ</p>
                <div className="action-buttons">
                  <button className="edit-btn" onClick={() => editFood(item)}>
                    ✏️ Sửa
                  </button>
                  <button
                    className="delete-btn"
                    onClick={() => removeFood(item._id)}
                  >
                    🗑️ Xóa
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="empty-state">
            <div className="empty-icon">📦</div>
            <p>Chưa có sản phẩm nào!</p>
            <button
              className="add-first-btn"
              onClick={() => setShowAddForm(true)}
            >
              ➕ Thêm sản phẩm đầu tiên
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Product;
