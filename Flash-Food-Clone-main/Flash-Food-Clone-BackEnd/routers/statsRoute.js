import express from "express";
import {
  getStatistics,
  getTopSellingProducts,
} from "../controllers/statsController.js";
import { adminMiddleware } from "../middleware/auth.js";

const statsRouter = express.Router();

statsRouter.get("/", adminMiddleware, getStatistics);
statsRouter.get("/top-products", adminMiddleware, getTopSellingProducts);

export default statsRouter;


