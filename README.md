<div align="center">

# 🎓 Diplomate

### Learn at your pace. Keep your progress. Get help when you need it.

Full-stack learning platform for course discovery, video lessons, purchases, progress tracking, and study chat.

[Get started](#-get-started) · [Features](#-what-you-can-do) · [Configuration](#-configure-your-environment) · [Deploy](#-deploy)

</div>

---

## 🧭 Contents

- [What you can do](#-what-you-can-do)
- [How it fits together](#-how-it-fits-together)
- [Get started](#-get-started)
- [Configure your environment](#-configure-your-environment)
- [Useful commands](#-useful-commands)
- [Deploy](#-deploy)
- [API map](#-api-map)
- [Project layout](#-project-layout)
- [Troubleshooting](#-troubleshooting)

## ✨ What you can do

| For learners | For admins |
| --- | --- |
| Browse courses and view course details | Create courses and upload lesson videos |
| Buy access with Razorpay | Manage courses and registered users |
| Watch lessons and track completion | View platform totals and manage roles |
| Verify an account by email | Configure a study chatbot for learners |

## 🧩 How it fits together

    React + Vite frontend ──HTTP──▶ Express API ──▶ MongoDB
           │                            ├─────────▶ Razorpay
           │                            ├─────────▶ SMTP email
           └── study chat ──────────────└─────────▶ OpenRouter (optional)

**Stack:** React 18, Vite, Express 4, MongoDB/Mongoose, JWT, Multer, Razorpay, Nodemailer.

## 🚀 Get started

### 1. Install prerequisites

- Node.js 20 or newer
- MongoDB (local or managed)
- SMTP credentials for account verification and password reset

Razorpay, OpenRouter, and reCAPTCHA are optional integrations. Configure them below to enable those features.

### 2. Configure the API

    cd server
    cp .env.example .env

Edit server/.env: set your database URL, SMTP details, frontend URL, and three **different** random JWT secrets (each at least 32 characters).

### 3. Install and run

Open two terminals from the repository root:

**Terminal A — API**

    cd server
    npm ci
    npm run dev

**Terminal B — frontend**

    cd frontend
    npm ci
    npm run dev

Open the local URL printed by Vite (usually http://localhost:5173). The API listens on port 5000 by default; check http://localhost:5000/health for its health response.

<details>
<summary>Run the API with production settings locally</summary>

    cd server
    npm start

</details>

## 🔐 Configure your environment

### Server: server/.env

Use [server/.env.example](server/.env.example) as a starting point. Never commit your real .env file.

| Variable | Needed for | Notes |
| --- | --- | --- |
| DB | API startup | MongoDB connection string |
| Jwt_Sec | API startup | Random secret, 32+ characters |
| Activation_Secret | API startup | Separate random secret, 32+ characters |
| Forgot_Secret | API startup | Separate random secret, 32+ characters |
| Gmail, Password | API startup | SMTP account and app password |
| frontendurl | API startup | Frontend origin; used in reset links |
| PORT | Optional | Defaults to 5000 |
| CORS_ORIGINS | Production | Comma-separated exact frontend origins |
| Razorpay_Key, Razorpay_Secret | Payments | Use test credentials while developing |
| OPENROUTER_API_KEY | Study chat | Leave unset to disable chat responses |
| OPENROUTER_MODEL | Study chat | Optional model override |
| RECAPTCHA_SECRET | CAPTCHA | Set together with the frontend site key |
| MAX_UPLOAD_BYTES | Uploads | Defaults to 500 MiB per file |

### Frontend: frontend/.env

    VITE_API_URL=http://localhost:5000
    # Optional. Set with RECAPTCHA_SECRET on the server.
    VITE_RECAPTCHA_SITE_KEY=

For deployment, set VITE_API_URL to the public API origin **before building**; Vite embeds it into the generated frontend. Set server CORS_ORIGINS and frontendurl to the public frontend origin.

## 🛠 Useful commands

| Directory | Command | What it does |
| --- | --- | --- |
| frontend | npm run dev | Start Vite development server |
| frontend | npm run build | Create production assets in dist/ |
| frontend | npm run lint | Check frontend source |
| frontend | npm run preview | Preview the production build locally |
| server | npm run dev | Start API with Nodemon |
| server | npm start | Start API process |

## 🌍 Deploy

1. **Build the frontend:** from frontend, run npm ci && npm run build; publish frontend/dist through a static host.
2. **Deploy the API:** from server, run npm ci --omit=dev && npm start with production environment variables.
3. **Set frontend routing:** configure the static host to serve index.html for React routes such as /courses and /account.
4. **Set origins:** set server frontendurl and CORS_ORIGINS to the exact HTTPS frontend origin(s). Set frontend VITE_API_URL to the HTTPS API origin.
5. **Use managed services:** restrict MongoDB network access, enable backups, and use production SMTP and payment credentials.
6. **Check health:** configure the host to probe GET /health.

> **Uploads:** the current API stores files on local disk in server/uploads. Use a persistent volume for a single instance, or move uploads to object storage before scaling to ephemeral or multiple API instances.

## 🗺 API map

All application endpoints are prefixed with /api.

| Area | Endpoints |
| --- | --- |
| Accounts | POST /user/register, /user/verify, /user/login, /user/forgot, /user/reset; GET /user/me |
| Courses | GET /course/all, GET /course/:id, GET /mycourse |
| Lessons | GET /lectures/:courseId, GET /lecture/:lectureId, progress under /user/progress |
| Checkout | POST /course/checkout/:courseId, POST /verification/:courseId |
| Admin | Course and lesson management, GET /stats, GET /users, PUT /user/:id |
| Chat | POST /chat (authenticated) |

Health endpoint: GET /health (outside the /api prefix).

## 🗂 Project layout

    Diplomate/
    ├── frontend/          # React app, pages, contexts, and assets
    ├── server/
    │   ├── controllers/   # API handlers
    │   ├── models/        # Mongoose schemas
    │   ├── routes/        # Express routes
    │   ├── uploads/       # Local course thumbnails and lesson videos
    │   └── index.js       # API startup and middleware
    └── README.md

## 🧯 Troubleshooting

<details>
<summary>API exits with a missing environment variable</summary>

Make sure server/.env exists and includes the required database, email, frontend URL, and three distinct JWT secret values. Restart the API after changing it.

</details>

<details>
<summary>Frontend requests fail with a network or CORS error</summary>

Check that the API is running, VITE_API_URL points to it, and the frontend origin appears in server CORS_ORIGINS. Restart Vite after editing frontend/.env.

</details>

<details>
<summary>Payments or chatbot are unavailable</summary>

Payments need Razorpay_Key and Razorpay_Secret. Chat needs OPENROUTER_API_KEY. These integrations can be left unset when not in use.

</details>
