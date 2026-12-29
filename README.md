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
- [Developer guide](#-developer-guide)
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

## 📚 Developer guide

For a deeper explanation of user roles, database models, authentication and authorization, uploads, payments, progress tracking, and the study chatbot, see [notes.md](notes.md).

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

The frontend uses same-origin API requests by default. Vite proxies `/api` and `/uploads` to `http://localhost:5000` during local development. If the frontend and API use separate public origins, set `VITE_API_URL` to the API origin before building; set server `CORS_ORIGINS` and `frontendurl` to the public frontend origin.

## 🛠 Useful commands

| Directory | Command | What it does |
| --- | --- | --- |
| frontend | npm run dev | Start Vite development server |
| frontend | npm run build | Create production assets in dist/ |
| frontend | npm run lint | Check frontend source |
| frontend | npm run preview | Preview the production build locally |
| server | npm run dev | Start API with Nodemon |
| server | npm start | Start API process |

## 🌍 Deploy to AWS

For the full console walkthrough, see [deployment.md](deployment.md). It includes a low-cost EC2 path and Free Tier eligibility notes.

The repository includes a Docker Compose deployment for one EC2 instance. Nginx serves the Vite build, forwards `/api` and `/uploads` to Express, and falls back to `index.html` for React routes. This keeps the frontend and API on one origin. Course files persist in a host directory that should be on EBS. MongoDB remains a managed external service such as MongoDB Atlas.

### 1. Prepare AWS services

- Launch an Ubuntu 24.04 or Amazon Linux 2023 EC2 instance with Docker Engine and the Docker Compose plugin installed. Allow inbound HTTP from the internet only through an Application Load Balancer (ALB); allow SSH only from your administration IP. Do not expose port 5000.
- Attach and mount an EBS volume at `/srv/diplomate/uploads`, and make it writable by the Docker container (UID 1000). Keep this mount across instance replacement and take EBS snapshots. A local instance-store disk is not persistent.
- Create an ALB with an HTTPS listener and an ACM certificate for your domain. Forward to the instance on port 80, and set its health check path to `/health`. Point the domain at the ALB.
- Configure MongoDB Atlas network access for the EC2 outbound address or VPC egress path. Use a least-privilege database user and enable Atlas backups.

### 2. Configure the app

From the repository root, create a root `.env` (Compose settings) and `server/.env` (API secrets):

    cp .env.example .env
    cp server/.env.example server/.env

Replace the example values in `server/.env` with production values. Set `DB` to the Atlas connection string, `frontendurl` and `CORS_ORIGINS` to the exact HTTPS origin, and generate three distinct JWT secrets of at least 32 characters. Use production SMTP and live Razorpay credentials as needed. Keep both `.env` files out of source control.

`frontendurl` and `CORS_ORIGINS` are also set by Compose from `PUBLIC_ORIGIN`, so that root setting is authoritative at runtime. Browser API requests use the same origin by default; no frontend API URL build setting is needed.

### 3. Deploy

On the EC2 instance, clone or copy this repository and run:

    docker compose up -d --build
    docker compose ps
    docker compose logs -f api

Check `https://learn.example.com/health`, then verify a deep link such as `/courses` loads and the browser can call `/api`. Rebuild after code changes with `docker compose up -d --build`.

### Operations and limits

- Keep the EBS upload mount and back it up; losing it removes course thumbnails and videos even if MongoDB is intact. The current model stores upload paths in MongoDB and files on the mounted disk.
- This one-instance deployment is suitable for a small installation. It does not provide multi-instance availability. Moving to ECS/App Runner or multiple instances requires shared object storage for uploads and an accompanying change to the upload/delete code.
- Store production secrets on the instance with restricted file permissions or migrate them to AWS Secrets Manager and inject them at runtime. Do not put secrets in the image, Compose file, or frontend build variables.
- Keep the EC2 security group private behind the ALB where possible. The ALB performs HTTPS termination; the Compose web container listens on port 80 internally.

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
