import "dotenv/config";
import readline from "node:readline";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import userModel from "../models/userModel.js";

const prompt = (question) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });

const promptHidden = (question) =>
  new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== "function") {
      reject(new Error("Run this command in an interactive terminal."));
      return;
    }

    process.stdout.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");

    let value = "";
    const onData = (key) => {
      if (key === "\u0003") {
        input.setRawMode(false);
        input.pause();
        process.stdout.write("\n");
        reject(new Error("Password reset cancelled."));
        return;
      }

      if (key === "\r" || key === "\n") {
        input.removeListener("data", onData);
        input.setRawMode(false);
        input.pause();
        process.stdout.write("\n");
        resolve(value);
        return;
      }

      if (key === "\u007f" || key === "\b") {
        value = value.slice(0, -1);
        return;
      }

      if (key >= " ") {
        value += key;
        process.stdout.write("*");
      }
    };

    input.on("data", onData);
  });

const run = async () => {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error("MONGO_URI is missing from the backend .env file.");
  }

  const email = (await prompt("Account email to reset: ")).toLowerCase();
  if (!email) throw new Error("Email is required.");

  const password = await promptHidden("New password (minimum 8 characters): ");
  if (password.length < 8) {
    throw new Error("Password must contain at least 8 characters.");
  }

  const confirmation = await promptHidden("Confirm new password: ");
  if (password !== confirmation) {
    throw new Error("Passwords do not match.");
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected database: ${mongoose.connection.name}`);
  const user = await userModel.findOne({ email }).select("_id email");
  if (!user) {
    throw new Error(`No account found for ${email}. Register that account first.`);
  }

  user.password = await bcrypt.hash(password, 10);
  user.isAdmin = true;
  user.role = "admin";
  await user.save();

  const savedUser = await userModel.findById(user._id).select("password");
  const passwordVerified = await bcrypt.compare(password, savedUser.password);
  if (!passwordVerified) {
    throw new Error("Saved password verification failed.");
  }

  console.log(`Password reset successfully. Admin access enabled for ${email}.`);
  console.log("Saved password hash verified successfully.");
};

run()
  .catch((error) => {
    console.error("Password reset failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
