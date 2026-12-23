import "./courseCard.css";
import { server } from "../../main";
import { UserData } from "../../context/UserContext";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import axios from "axios";
import { CourseData } from "../../context/CourseContext";

const CourseCard = ({ course }) => {
  const navigate = useNavigate();
  const { user, isAuth } = UserData();
  const { fetchCourses } = CourseData();

  const deleteHandler = async (id) => {
    if (window.confirm("Are you sure you want to delete this course?")) {
      try {
        const { data } = await axios.delete(`${server}/api/course/${id}`, {
          headers: {
            token: localStorage.getItem("token"),
          },
        });

        toast.success(data.message);
        fetchCourses();
      } catch (error) {
        toast.error(error.response?.data?.message || "Unable to delete course");
      }
    }
  };

  return (
    <div className="course-card">
      <img src={`${server}/${course.image}`} alt={course.title} className="course-image" />

      <h3 className="course-title">{course.title}</h3>
      <p className="course-info">👨‍🏫 Instructor: {course.createdBy}</p>
      <p className="course-info">⏳ Duration: {course.duration} hours</p>
      <p className="course-price">💸 ₹{course.price}</p>

      {isAuth ? (
        user?.role !== "admin" ? (
          user.subscription.includes(course._id) ? (
            <button
              onClick={() => navigate(`/course/study/${course._id}`)}
              className="course-btn"
            >
              📘 Study
            </button>
          ) : (
            <button
              onClick={() => navigate(`/course/${course._id}`)}
              className="course-btn"
            >
              🚀 Get Started
            </button>
          )
        ) : (
          <button
            onClick={() => navigate(`/course/study/${course._id}`)}
            className="course-btn"
          >
            🧠 Study
          </button>
        )
      ) : (
        <button onClick={() => navigate("/login")} className="course-btn">
          🚀 Get Started
        </button>
      )}

      {user?.role === "admin" && (
        <button onClick={() => deleteHandler(course._id)} className="delete-btn">
          ❌ Delete
        </button>
      )}
    </div>
  );
};

export default CourseCard;
