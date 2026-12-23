import "./paymentsuccess.css";
import { Link, Navigate, useParams } from "react-router-dom";

const PaymentSuccess = ({ user }) => {
  const params = useParams();
  if (!user?.subscription?.includes(params.id)) return <Navigate to="/courses" replace />;
  return (
    <div className="payment-success-page">
      {user && (
        <div className="success-message">
          <h2>Payment successful</h2>
          <p>Your course subscription has been activated</p>
          <Link to={`/${user._id}/dashboard`} className="common-btn">
            Go to Dashboard
          </Link>
        </div>
      )}
    </div>
  );
};

export default PaymentSuccess;
