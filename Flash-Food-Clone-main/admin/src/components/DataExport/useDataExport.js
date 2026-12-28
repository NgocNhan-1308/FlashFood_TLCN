import { useState } from "react";

const createExportId = () => crypto.randomUUID();

export const useDataExport = () => {
  const [exportHistory, setExportHistory] = useState([]);
  const [scheduledExports, setScheduledExports] = useState([]);

  const addToHistory = (exportInfo) => {
    const historyItem = {
      id: createExportId(),
      ...exportInfo,
      timestamp: new Date(),
    };

    setExportHistory((prev) => [historyItem, ...prev.slice(0, 9)]);
  };

  const scheduleExport = (schedule) => {
    const now = new Date();
    const nextRun =
      schedule.frequency === "daily"
        ? new Date(now.getTime() + 24 * 60 * 60 * 1000)
        : schedule.frequency === "weekly"
          ? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
          : schedule.frequency === "monthly"
            ? new Date(now.getFullYear(), now.getMonth() + 1, now.getDate())
            : now;

    const scheduledItem = {
      id: createExportId(),
      ...schedule,
      createdAt: now,
      nextRun,
    };

    setScheduledExports((prev) => [...prev, scheduledItem]);
  };

  return {
    exportHistory,
    scheduledExports,
    addToHistory,
    scheduleExport,
  };
};
