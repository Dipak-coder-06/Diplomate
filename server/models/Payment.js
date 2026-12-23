import mongoose from "mongoose";

const schema = new mongoose.Schema({
  razorpay_order_id: {
    type: String,
    required: true,
  },
  razorpay_payment_id: {
    type: String,
  },
  razorpay_signature: {
    type: String,
  },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  course: { type: mongoose.Schema.Types.ObjectId, ref: "Courses", required: true },
  amount: { type: Number, required: true },
  status: { type: String, enum: ["created", "paid"], default: "created" },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

schema.index({ razorpay_order_id: 1 }, { unique: true });
schema.index({ razorpay_payment_id: 1 }, { unique: true, sparse: true });

export const Payment = mongoose.model("Payment", schema);
