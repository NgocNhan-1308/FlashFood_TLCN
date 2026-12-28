import { useContext, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { StoreContext } from "../../context/StoreContext";
import "./ChatBox.scss";

const starterMessages = [
  { icon: "🍜", label: "Gợi ý món ngon", prompt: "Gợi ý món ngon" },
  { icon: "📦", label: "Theo dõi đơn hàng", prompt: "Tra cứu đơn hàng" },
  { icon: "🛵", label: "Phí giao hàng", prompt: "Phí giao hàng" },
];

const ChatBox = () => {
  const { url, token, getImageUrl } = useContext(StoreContext);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const navigate = useNavigate();
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Chào bạn! 👋 Mình là Flash Food, trợ lý đặt món của bạn. Hôm nay bạn muốn ăn gì? Mình có thể gợi ý món ngon, theo dõi đơn hàng và hỗ trợ thông tin giao hàng.",
    },
  ]);
  const endRef = useRef(null);

  const openFood = (foodId) => {
    if (!foodId) return;
    setOpen(false);
    navigate(`/product/${encodeURIComponent(foodId)}`);
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, sending]);

  const sendMessage = async (text) => {
    const message = text.trim();
    if (!message || sending) return;

    setMessages((current) => [...current, { role: "user", content: message }]);
    setInput("");
    setSending(true);

    try {
      const response = await axios.post(
        `${url}/api/chat/respond`,
        {
          message,
          history: messages.slice(-8),
        },
        {
          headers: token ? { token } : {},
        },
      );

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content:
            response.data?.reply ||
            "Mình chưa thể trả lời lúc này. Bạn vui lòng thử lại.",
          recommendations: Array.isArray(response.data?.recommendations)
            ? response.data.recommendations
            : [],
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content:
            error.response?.data?.message ||
            "Không thể kết nối tới Flash Food. Vui lòng thử lại.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`chat-widget ${open ? "chat-widget-open" : ""}`}>
      {open && (
        <section className="chat-panel" aria-label="Trò chuyện với Flash Food">
          <header className="chat-header">
            <div className="chat-assistant">
              <span className="chat-avatar" aria-hidden="true">
                FF
              </span>
              <div className="chat-assistant-copy">
                <strong>Flash Food</strong>
                <span className="chat-status">
                  <i /> Trợ lý đặt món <b>·</b> Trực tuyến
                </span>
              </div>
            </div>
            <button
              type="button"
              className="chat-close"
              onClick={() => setOpen(false)}
              aria-label="Đóng trò chuyện"
            >
              ×
            </button>
          </header>

          <div className="chat-messages" aria-live="polite">
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`chat-message-group chat-message-group-${message.role}`}
              >
                <div className={`chat-message chat-message-${message.role}`}>
                  {message.content.split("\n").map((line, lineIndex) => (
                    <span key={lineIndex}>{line || "\u00A0"}</span>
                  ))}
                </div>
                {message.role === "assistant" &&
                  message.recommendations?.length > 0 && (
                    <div className="chat-recommendations">
                      <span className="chat-recommendations-title">
                      {message.recommendations.some(
                        (food) => Number.isFinite(food.distanceKm),
                      )
                        ? "Quán gần địa chỉ mặc định"
                        : "Món ngon dành cho bạn"}
                      </span>
                      {message.recommendations.map((food) => (
                        <button
                          type="button"
                          className="chat-product-card"
                          key={food.id}
                          onClick={() => openFood(food.id)}
                        >
                          <span className="chat-product-image">
                            {food.image ? (
                              <img
                                src={getImageUrl(food.image)}
                                alt=""
                                loading="lazy"
                              />
                            ) : (
                              <span aria-hidden="true">🍽️</span>
                            )}
                          </span>
                          <span className="chat-product-info">
                            <strong>{food.name}</strong>
                            <span>
                              {Number(food.price || 0).toLocaleString("vi-VN")} ₫
                            </span>
                            {Number.isFinite(food.distanceKm) && (
                              <span className="chat-product-location">
                                {food.address ? `${food.address} · ` : ""}
                                Cách {food.distanceKm} km
                              </span>
                            )}
                          </span>
                          <span className="chat-product-arrow" aria-hidden="true">
                            →
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}
            {sending && (
              <div
                className="chat-message chat-message-assistant chat-typing"
                aria-label="Flash Food đang trả lời"
              >
                <i /><i /><i />
              </div>
            )}
            <div ref={endRef} />
          </div>

          {messages.length === 1 && (
            <div className="chat-starters">
              <span className="chat-starters-label">Bạn cần hỗ trợ gì?</span>
              <div className="chat-starter-options">
                {starterMessages.map((message) => (
                  <button
                    type="button"
                    key={message.prompt}
                    onClick={() => sendMessage(message.prompt)}
                  >
                    <span aria-hidden="true">{message.icon}</span>
                    {message.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            className="chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage(input);
            }}
          >
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Nhập món bạn đang thèm..."
              maxLength={1000}
              aria-label="Tin nhắn"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Gửi"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 20.7V3.3L21 12 3 20.7Zm2-3.2 10.9-5.5L5 6.5v3.7l5.5 1.8L5 13.8v3.7Z" />
              </svg>
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="chat-launcher"
        onClick={() => setOpen((current) => !current)}
        aria-label={open ? "Đóng Flash Food" : "Mở Flash Food"}
        aria-expanded={open}
      >
        {open ? (
          <span>×</span>
        ) : (
          <>
            <span className="chat-launcher-icon">FF</span>
            <span className="chat-launcher-text">Flash Food</span>
          </>
        )}
      </button>
    </div>
  );
};

export default ChatBox;
