import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

export const isAuth = async (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "") || req.headers.token;

  if (!token)
    return res.status(401).json({ message: "Please log in" });

  let decodedData;
  try {
    decodedData = jwt.verify(token, process.env.Jwt_Sec);
  } catch (error) {
    return res.status(401).json({ message: "Invalid or expired login token" });
  }

  try {
    req.user = await User.findById(decodedData._id);
  } catch (error) {
    return next(error);
  }

  if (!req.user) return res.status(401).json({ message: "Account not found" });
  return next();
};

export const isAdmin = (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "admin")
      return res.status(403).json({
        message: "You are not admin",
      });

    next();
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};
