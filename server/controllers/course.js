import { getPaymentClient } from "../config/payment.js";
import TryCatch from "../middlewares/TryCatch.js";
import { Courses } from "../models/Courses.js";
import { Lecture } from "../models/Lecture.js";
import { User } from "../models/User.js";
import crypto from "crypto";
import { Payment } from "../models/Payment.js";
import { Progress } from "../models/Progress.js";
import jwt from "jsonwebtoken";
import path from "node:path";
import { fileURLToPath } from "node:url";

const uploadsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../uploads");
const signedVideoUrl = (lecture, userId) => {
  const token = jwt.sign(
    { purpose: "lecture-media", lectureId: lecture._id.toString(), userId: userId.toString() },
    process.env.Jwt_Sec,
    { expiresIn: "10m" }
  );
  return `api/lecture/${lecture._id}/media?token=${encodeURIComponent(token)}`;
};

export const getAllCourses = TryCatch(async (req, res) => {
  const courses = await Courses.find();
  res.json({
    courses,
  });
});

export const getSingleCourse = TryCatch(async (req, res) => {
  const course = await Courses.findById(req.params.id);
  if (!course) return res.status(404).json({ message: "Course not found" });

  res.json({
    course,
  });
});

export const fetchLectures = TryCatch(async (req, res) => {
  const lectures = await Lecture.find({ course: req.params.id });

  const user = await User.findById(req.user._id);
  if (!user) return res.status(401).json({ message: "Account not found" });

  if (user.role !== "admin" && !user.subscription.some((courseId) => courseId.equals(req.params.id)))
    return res.status(400).json({
      message: "You have not subscribed to this course",
    });

  res.json({
    lectures: lectures.map((lecture) => {
      const result = lecture.toObject();
      result.video = signedVideoUrl(lecture, user._id);
      return result;
    }),
  });
});

export const fetchLecture = TryCatch(async (req, res) => {
  const lecture = await Lecture.findById(req.params.id);
  if (!lecture) return res.status(404).json({ message: "Lecture not found" });

  const user = await User.findById(req.user._id);
  if (!user) return res.status(401).json({ message: "Account not found" });

  if (user.role !== "admin" && !user.subscription.some((courseId) => courseId.equals(lecture.course)))
    return res.status(400).json({
      message: "You have not subscribed to this course",
    });

  const result = lecture.toObject();
  result.video = signedVideoUrl(lecture, user._id);
  res.json({ lecture: result });
});

export const fetchLectureMedia = TryCatch(async (req, res) => {
  const { token } = req.query;
  if (typeof token !== "string" || !token)
    return res.status(401).json({ message: "A valid video access token is required" });

  let payload;
  try {
    payload = jwt.verify(token, process.env.Jwt_Sec);
  } catch {
    return res.status(401).json({ message: "Video access link expired or invalid" });
  }
  if (payload.purpose !== "lecture-media" || payload.lectureId !== req.params.id)
    return res.status(401).json({ message: "Video access link is invalid" });

  const [lecture, user] = await Promise.all([
    Lecture.findById(payload.lectureId),
    User.findById(payload.userId),
  ]);
  if (!lecture || !user) return res.status(404).json({ message: "Lecture not found" });
  if (user.role !== "admin" && !user.subscription.some((courseId) => courseId.equals(lecture.course)))
    return res.status(403).json({ message: "You do not have access to this lesson" });

  const videoPath = path.join(uploadsDirectory, path.basename(lecture.video));
  res.set("Cache-Control", "private, no-store");
  res.sendFile(videoPath, (error) => {
    if (error && !res.headersSent) res.status(error.statusCode || 404).end();
  });
});

export const getMyCourses = TryCatch(async (req, res) => {
  const courses = await Courses.find({ _id: req.user.subscription });

  res.json({
    courses,
  });
});

export const checkout = TryCatch(async (req, res) => {
  const user = await User.findById(req.user._id);
  const course = await Courses.findById(req.params.id);

  if (!user || !course) return res.status(404).json({ message: "User or course not found" });
  if (!Number.isFinite(course.price) || course.price <= 0)
    return res.status(400).json({ message: "Course price is invalid" });

  if (user.subscription.some((courseId) => courseId.equals(course._id))) {
    return res.status(400).json({
      message: "You already have this course",
    });
  }

  await Payment.deleteMany({ status: "created", createdAt: { $lt: new Date(Date.now() - 30 * 60 * 1000) } });

  const options = {
    amount: Math.round(Number(course.price) * 100),
    currency: "INR",
    receipt: `${req.user._id}-${course._id}-${Date.now()}`.slice(0, 40),
  };

  const order = await getPaymentClient().orders.create(options);
  await Payment.create({
    razorpay_order_id: order.id,
    user: user._id,
    course: course._id,
    amount: order.amount,
  });

  res.status(201).json({
    order,
    course,
    key: process.env.Razorpay_Key,
  });
});

export const paymentVerification = TryCatch(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    req.body;

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
    return res.status(400).json({ message: "Incomplete payment details" });

  const payment = await Payment.findOne({
    razorpay_order_id,
    user: req.user._id,
    course: req.params.id,
    status: "created",
  });
  if (!payment) return res.status(400).json({ message: "Payment order is invalid or already processed" });
  if (payment.createdAt.getTime() < Date.now() - 30 * 60 * 1000)
    return res.status(400).json({ message: "Payment order has expired. Please start checkout again." });

  const expectedSignature = crypto
    .createHmac("sha256", process.env.Razorpay_Secret)
    .update(`${payment.razorpay_order_id}|${razorpay_payment_id}`)
    .digest("hex");

  const supplied = Buffer.from(razorpay_signature, "hex");
  const expected = Buffer.from(expectedSignature, "hex");
  const isAuthentic = supplied.length === expected.length && crypto.timingSafeEqual(expected, supplied);

  if (isAuthentic) {
    const user = await User.findById(req.user._id);

    const course = await Courses.findById(req.params.id);
    if (!user || !course) return res.status(404).json({ message: "User or course not found" });
    if (user.subscription.some((courseId) => courseId.equals(course._id))) return res.status(409).json({ message: "Course already purchased" });

    await User.updateOne({ _id: user._id }, { $addToSet: { subscription: course._id } });
    await Progress.updateOne(
      { user: user._id, course: course._id },
      { $setOnInsert: { completedLectures: [] } },
      { upsert: true }
    );
    await Payment.updateOne(
      { _id: payment._id, status: "created" },
      { $set: { razorpay_payment_id, razorpay_signature, status: "paid" } }
    );

    res.status(200).json({
      message: "Course Purchased Successfully",
    });
  } else {
    return res.status(400).json({
      message: "Payment Failed",
    });
  }
});

export const addProgress = TryCatch(async (req, res) => {
  const { lectureId } = req.query;
  if (!req.query.course || !lectureId)
    return res.status(400).json({ message: "Course and lecture are required" });

  const lecture = await Lecture.findOne({ _id: lectureId, course: req.query.course });
  if (!lecture) return res.status(404).json({ message: "Lecture not found" });

  const user = await User.findById(req.user._id);
  if (!user) return res.status(401).json({ message: "Account not found" });
  if (user.role !== "admin" && !user.subscription.some((id) => id.equals(req.query.course)))
    return res.status(403).json({ message: "You have not subscribed to this course" });

  const progress = await Progress.findOne({
    user: req.user._id,
    course: req.query.course,
  });

  if (!progress) return res.status(404).json({ message: "Course progress not found" });

  await Progress.updateOne(
    { _id: progress._id },
    { $addToSet: { completedLectures: lecture._id } }
  );

  res.status(200).json({
    message: "Progress recorded",
  });
});

export const getYourProgress = TryCatch(async (req, res) => {
  if (!req.query.course) return res.status(400).json({ message: "Course is required" });
  const user = await User.findById(req.user._id);
  if (!user) return res.status(401).json({ message: "Account not found" });
  if (user.role !== "admin" && !user.subscription.some((id) => id.equals(req.query.course)))
    return res.status(403).json({ message: "You have not subscribed to this course" });

  const progress = await Progress.findOne({
    user: req.user._id,
    course: req.query.course,
  });

  if (!progress) return res.status(404).json({ message: "Course progress not found" });

  const lectureIds = await Lecture.find({ course: req.query.course }).distinct("_id");
  const completedIds = new Set(progress.completedLectures.map((id) => id.toString()));
  const allLectures = lectureIds.length;
  const completedLectures = lectureIds.filter((id) => completedIds.has(id.toString())).length;

  const courseProgressPercentage = allLectures ? (completedLectures * 100) / allLectures : 0;

  res.json({
    courseProgressPercentage,
    completedLectures,
    allLectures,
    progress: [progress],
  });
});
