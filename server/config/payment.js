import "dotenv/config";
import Razorpay from "razorpay";

export const getPaymentClient = () => {
  const key_id = process.env.Razorpay_Key;
  const key_secret = process.env.Razorpay_Secret;
  if (!key_id || !key_secret) throw new Error("Payment provider is not configured");
  return new Razorpay({ key_id, key_secret });
};
