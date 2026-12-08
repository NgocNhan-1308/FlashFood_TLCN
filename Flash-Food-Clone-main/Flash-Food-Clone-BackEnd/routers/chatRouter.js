import express from "express";
import { chatRespond } from "../controllers/chatController.js";

const chatRouter = express.Router();

chatRouter.post("/respond", chatRespond);

export default chatRouter;
