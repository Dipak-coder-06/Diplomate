import { useState } from "react";
import "./auth.css";
import { Link, useNavigate } from "react-router-dom";
import { UserData } from "../../context/UserContext";
import ReCAPTCHA from "react-google-recaptcha";

const Verify = () => {
  const [otp, setOtp] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
  const { btnLoading, verifyOtp } = UserData();
  const navigate = useNavigate();

  const onCaptchaChange = (value) => setCaptchaToken(value || "");

  const submitHandler = async (e) => {
    e.preventDefault();
    await verifyOtp(otp, navigate, captchaToken);
  };

  return (
    <div className="auth-page">
      <div className="auth-form">
        <h2>Verify Account</h2>
        <form onSubmit={submitHandler}>
          <label>Enter OTP</label>
          <input type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} required />
          {captchaSiteKey && <ReCAPTCHA sitekey={captchaSiteKey} onChange={onCaptchaChange} />}
          <button className="common-btn" disabled={btnLoading || (Boolean(captchaSiteKey) && !captchaToken)}>
            {btnLoading ? <span className="loader"></span> : "Verify"}
          </button>
        </form>
        <p>Go to <Link to="/login">Login</Link></p>
      </div>
    </div>
  );
};

export default Verify;
