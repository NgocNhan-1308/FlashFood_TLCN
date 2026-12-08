import { useContext, useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import axios from "axios";
import { StoreContext } from "../../context/StoreContext";

const OrderStatus = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { url } = useContext(StoreContext);
  const [status, setStatus] = useState("loading");
  const [orderId, setOrderId] = useState("");
  const [message, setMessage] = useState("");
  const [provider, setProvider] = useState("");

  useEffect(() => {
    const orderIdParam = searchParams.get("orderId");
    const selectedProvider = searchParams.get("provider") || "momo";
    let active = true;

    const verifyPayment = async () => {
      if (!orderIdParam) {
        setMessage("Không nhận được mã đơn hàng để xác minh thanh toán.");
        setStatus("error");
        return;
      }
      if (!["momo", "zalopay", "vnpay"].includes(selectedProvider)) {
        setMessage("Phương thức thanh toán không hợp lệ.");
        setStatus("error");
        return;
      }

      setOrderId(orderIdParam);
      setProvider(selectedProvider);
      try {
        const response = await axios.get(
          `${url}/api/payment/${selectedProvider}/status/${orderIdParam}`,
          { withCredentials: true },
        );
        if (!active) return;

        if (response.data.paymentStatus === "paid") {
          setStatus("success");
        } else if (
          ["failed", "canceled", "refunded"].includes(
            response.data.paymentStatus,
          )
        ) {
          setMessage(
            "Giao dịch chưa hoàn tất. Bạn có thể thử lại hoặc chọn phương thức thanh toán khác.",
          );
          setStatus("failed");
        } else {
          setMessage(
            `${selectedProvider.toUpperCase()} chưa xác nhận giao dịch. Vui lòng kiểm tra lại trong mục đơn hàng của tôi.`,
          );
          setStatus("pending");
        }
      } catch (error) {
        if (!active) return;
        setMessage(
          error.response?.data?.message ||
            "Không thể xác minh trạng thái thanh toán. Vui lòng xem lại đơn hàng.",
        );
        setStatus("error");
      }
    };

    verifyPayment();
    return () => {
      active = false;
    };
  }, [searchParams, url]);

  if (status === "loading") {
    return (
      <div style={{ textAlign: "center", padding: "60px" }}>
        <div className="spinner"></div>
        <p>Đang xử lý thanh toán...</p>
      </div>
    );
  }

  return (
    <div
      style={{
        textAlign: "center",
        padding: "60px",
        maxWidth: "500px",
        margin: "0 auto",
      }}
    >
      {status === "success" ? (
        <>
          <div style={{ fontSize: "64px" }}>✅</div>
          <h2>Thanh toán {provider.toUpperCase()} thành công!</h2>
          <p>Cảm ơn bạn đã đặt hàng.</p>
          {orderId && <p>Mã đơn hàng: #{orderId}</p>}
          <button onClick={() => navigate("/myorders")} style={btnPrimary}>
            Xem đơn hàng
          </button>
          <button onClick={() => navigate("/")} style={btnSecondary}>
            Tiếp tục mua sắm
          </button>
        </>
      ) : (
        <>
          <div style={{ fontSize: "64px" }}>
            {status === "pending" ? "⏳" : "⚠️"}
          </div>
          <h2>
            {status === "pending"
              ? `Đang chờ ${provider.toUpperCase()} xác nhận`
              : status === "failed"
                ? "Thanh toán chưa thành công"
                : "Chưa thể xác minh thanh toán"}
          </h2>
          <p>{message}</p>
          {orderId && <p>Mã đơn hàng: #{orderId}</p>}
          <button onClick={() => navigate("/myorders")} style={btnPrimary}>
            Xem đơn hàng
          </button>
          <button onClick={() => navigate("/")} style={btnSecondary}>
            Tiếp tục mua sắm
          </button>
        </>
      )}
    </div>
  );
};

const btnPrimary = {
  background: "#ff6b4a",
  color: "white",
  border: "none",
  padding: "12px 24px",
  borderRadius: "40px",
  fontSize: "15px",
  fontWeight: "600",
  cursor: "pointer",
  margin: "10px",
};

const btnSecondary = {
  background: "#f1f5f9",
  color: "#475569",
  border: "1px solid #e2e8f0",
  padding: "12px 24px",
  borderRadius: "40px",
  fontSize: "15px",
  fontWeight: "600",
  cursor: "pointer",
  margin: "10px",
};

export default OrderStatus;
