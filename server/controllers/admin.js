import TryCatch from "../middlewares/TryCatch.js";
import { Courses } from "../models/Courses.js";
import { Lecture } from "../models/Lecture.js";
import { rm } from "node:fs/promises";
import { User } from "../models/User.js";
import { Progress } from "../models/Progress.js";
import { Payment } from "../models/Payment.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const uploadsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../uploads");
const uploadPath = (file) => file && `uploads/${path.basename(file.path)}`;
const storedFilePath = (storedPath) => path.join(uploadsDirectory, path.basename(storedPath));
const discardUpload = (file) => file?.path && rm(storedFilePath(file.path), { force: true });

const validText = (value) => typeof value === "string" && Boolean(value.trim());

export const createCourse = TryCatch(async (req, res) => {
  const { title, description, category, createdBy, duration, price } = req.body;

  const image = req.file;
  if (!image || !validText(title) || !validText(description) || !validText(category) || !validText(createdBy)) {
    await discardUpload(image);
    return res.status(400).json({ message: "Course details and a thumbnail are required" });
  }
  if (!Number.isFinite(Number(price)) || Number(price) <= 0 || !Number.isFinite(Number(duration)) || Number(duration) <= 0) {
    await discardUpload(image);
    return res.status(400).json({ message: "Price and duration must be positive numbers" });
  }

  try {
    await Courses.create({
      title: title.trim(),
      description: description.trim(),
      category: category.trim(),
      createdBy: createdBy.trim(),
      image: uploadPath(image),
      duration: Number(duration),
      price: Number(price),
    });
  } catch (error) {
    await discardUpload(image);
    throw error;
  }

  res.status(201).json({
    message: "Course Created Successfully",
  });
});

export const addLectures = TryCatch(async (req, res) => {
  const course = await Courses.findById(req.params.id);

  if (!course) {
    await discardUpload(req.file);
    return res.status(404).json({
      message: "No Course with this id",
    });
  }

  const { title, description } = req.body;

  const file = req.file;
  if (!file || !validText(title) || !validText(description)) {
    await discardUpload(file);
    return res.status(400).json({ message: "Lecture details and a video are required" });
  }

  let lecture;
  try {
    lecture = await Lecture.create({
      title: title.trim(),
      description: description.trim(),
      video: uploadPath(file),
      course: course._id,
    });
  } catch (error) {
    await discardUpload(file);
    throw error;
  }

  res.status(201).json({
    message: "Lecture Added",
    lecture,
  });
});

export const deleteLecture = TryCatch(async (req, res) => {
  const lecture = await Lecture.findById(req.params.id);
  if (!lecture) return res.status(404).json({ message: "Lecture not found" });

  await lecture.deleteOne();
  await Progress.updateMany({}, { $pull: { completedLectures: lecture._id } });
  if (lecture.video) await rm(storedFilePath(lecture.video), { force: true });

  res.json({ message: "Lecture Deleted" });
});

export const deleteCourse = TryCatch(async (req, res) => {
  const course = await Courses.findById(req.params.id);
  if (!course) return res.status(404).json({ message: "Course not found" });

  const lectures = await Lecture.find({ course: course._id });

  await Promise.all(lectures.map((lecture) => lecture.video && rm(storedFilePath(lecture.video), { force: true })));
  if (course.image) await rm(storedFilePath(course.image), { force: true });

  await Lecture.find({ course: req.params.id }).deleteMany();

  await course.deleteOne();

  await User.updateMany({}, { $pull: { subscription: req.params.id } });
  await Progress.deleteMany({ course: course._id });
  await Payment.deleteMany({ course: course._id, status: "created" });

  res.json({
    message: "Course Deleted",
  });
});

export const getAllStats = TryCatch(async (req, res) => {
  const [totalCourses, totalLectures, totalUsers] = await Promise.all([
    Courses.countDocuments(),
    Lecture.countDocuments(),
    User.countDocuments(),
  ]);

  const stats = {
    totalCourses,
    totalLectures,
    totalUsers,
  };

  res.json({
    stats,
  });
});

export const getAllUser = TryCatch(async (req, res) => {
  const users = await User.find({ _id: { $ne: req.user._id } }).select(
    "-password"
  );

  res.json({ users });
});

export const updateRole = TryCatch(async (req, res) => {
  if (req.user.mainrole !== "superadmin")
    return res.status(403).json({
      message: "This endpoint is assign to superadmin",
    });
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: "User not found" });
  if (user._id.equals(req.user._id)) return res.status(400).json({ message: "You cannot change your own role" });

  if (user.role === "user") {
    const previousRole = user.role;
    user.role = "admin";
    user.roleChanges.push({ from: previousRole, to: user.role, changedBy: req.user._id });
    await user.save();

    return res.status(200).json({
      message: "Role updated to admin",
    });
  }

  if (user.role === "admin") {
    const previousRole = user.role;
    user.role = "user";
    user.roleChanges.push({ from: previousRole, to: user.role, changedBy: req.user._id });
    await user.save();

    return res.status(200).json({
      message: "Role updated",
    });
  }
  return res.status(400).json({ message: "User role cannot be changed" });
});
