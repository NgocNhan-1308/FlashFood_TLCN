import { createContext, useContext } from "react";

export const NotificationContext = createContext();

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error(
      "useNotifications must be used within NotificationProvider",
    );
  }
  return context;
};

export const useNotification = () => {
  const { addNotification } = useNotifications();

  return {
    success: (title, message, options = {}) =>
      addNotification({ type: "success", title, message, ...options }),
    error: (title, message, options = {}) =>
      addNotification({ type: "error", title, message, ...options }),
    warning: (title, message, options = {}) =>
      addNotification({ type: "warning", title, message, ...options }),
    info: (title, message, options = {}) =>
      addNotification({ type: "info", title, message, ...options }),
    order: (title, message, options = {}) =>
      addNotification({ type: "order", title, message, ...options }),
    user: (title, message, options = {}) =>
      addNotification({ type: "user", title, message, ...options }),
    system: (title, message, options = {}) =>
      addNotification({ type: "system", title, message, ...options }),
    payment: (title, message, options = {}) =>
      addNotification({ type: "payment", title, message, ...options }),
  };
};
