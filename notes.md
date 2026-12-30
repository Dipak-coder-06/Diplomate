# Diplomate — Simple project notes

This guide explains how the main pieces of Diplomate work together. It focuses on **roles, database models, protected routes, video storage, and the study chatbot**.

## 1. The big picture

Diplomate has two main parts:

- **Frontend** — the React app in **frontend/**. It shows pages and sends HTTP requests.
- **Backend** — the Express API in **server/**. It checks requests, talks to MongoDB, handles payments and uploads, and calls outside services.

MongoDB stores records such as users, courses, lectures, payments, and progress. Course pictures and lesson videos are files stored on the server’s disk; MongoDB stores their file paths.

    Browser → React frontend → Express API → MongoDB
                                  ├────────→ local uploads folder
                                  ├────────→ Razorpay
                                  ├────────→ SMTP email service
                                  └────────→ OpenRouter → DeepSeek model

Most API routes start with **/api**. The health check is **/health**.

## 2. Roles: learner, admin, and superadmin

The User model has two role fields: **role** and **mainrole**. They answer different questions.

| Field/value | Meaning in this project |
| --- | --- |
| role = user | Normal learner account. This is the default for a new account. |
| role = admin | Can manage courses and lessons and view admin statistics. |
| mainrole = user | Normal account-level classification. This is the default. |
| mainrole = superadmin | Special account allowed to change other users’ role values. |

### What a learner can do

A signed-in learner can see their profile, list their purchased courses, access lessons for a course they purchased, record lesson progress, and use the chatbot.

### What an admin can do

An admin can create courses, upload lessons, delete courses and lessons, and view platform statistics. The server checks this role for admin endpoints; hiding an admin button in React is only a user-interface convenience and is not the security check.

### What a superadmin can do

The role-change controller checks that req.user.mainrole equals superadmin. It then switches another user’s role between user and admin. It prevents an account from changing its own role. Each successful change is appended to that user's `roleChanges` history with the previous role, new role, acting user's ID, and timestamp.

**Important:** registering a user does not create a superadmin. Both role fields default to user. A trusted operator must provision the first superadmin account through a controlled database/admin process. Do not expose this setup as a public registration option.

### Where role checks happen

- **server/middlewares/isAuth.js** verifies that the request has a valid login token and loads the user.
- **isAdmin** in that same file checks that the loaded user’s role is admin.
- **server/controllers/admin.js** separately checks mainrole for the user-role update action.
- React pages also hide or redirect admin screens, but only the backend checks protect data and actions.

## 3. Database models: what each collection stores

Mongoose models are blueprints for MongoDB documents. A field with a ref points at a different model’s MongoDB ID. It helps the app connect records, but it does not automatically delete related records when a parent is deleted; the controller handles cleanup.

### User — server/models/User.js

Stores one account:

- **name, email, password:** account details. The password is stored as a bcrypt hash, never as the original password.
- **role and mainrole:** permissions described above.
- **subscription:** an array of Course IDs the user has access to. Here “subscription” means course enrollment; it is not a recurring billing plan.
- **resetPasswordExpire:** time limit for a password-reset request.
- **createdAt and updatedAt:** added by Mongoose timestamps.

### Courses — server/models/Courses.js

Stores the course catalogue information:

- **title, description, category:** what the course is about.
- **image:** a path to the thumbnail file on the API server.
- **price:** course price, used to create a Razorpay order.
- **duration:** numeric duration shown by the frontend in hours.
- **createdBy:** instructor display name stored as text, not a User reference.
- **createdAt:** when the course record was created.

### Lecture — server/models/Lecture.js

Stores one lesson:

- **title and description:** lesson text.
- **video:** path to its uploaded video file.
- **course:** the Course ID that owns this lecture.
- **createdAt:** when it was added.

### Progress — server/models/Progress.js

Stores one user’s completed lessons in one course:

- **user:** User ID.
- **course:** Course ID.
- **completedLectures:** array of Lecture IDs marked complete.
- timestamps: when progress was created and last changed.

There is a unique index on user + course, so the intended shape is one progress record per learner per course. A record is created after course purchase. When a lecture is deleted, its ID is removed from progress records.

### Payment — server/models/Payment.js

Stores a Razorpay order and the app’s payment state:

- **razorpay_order_id:** provider order ID. It is unique.
- **razorpay_payment_id and razorpay_signature:** filled when a payment is verified.
- **user and course:** bind the order to the learner and course.
- **amount:** order amount in paise (the smallest INR unit).
- **status:** created while awaiting verification, then paid.
- **createdAt:** used to expire unfinished orders after 30 minutes.

The payment controller checks the signature and confirms that the pending order belongs to the current user and requested course before adding course access.

## 4. Protected routes: how login protection works

“Protected” means the backend requires a valid login token before it performs the route’s work.

### Login flow

1. The user submits email and password to POST /api/user/login.
2. The server finds the user and compares the submitted password with the bcrypt hash.
3. If they match, the server signs a JWT containing the user’s ID. The token expires after 15 days.
4. The frontend saves the token in browser local storage and sends it on later requests.

### Authentication middleware

**server/middlewares/isAuth.js** accepts either:

- Authorization: Bearer followed by the token (standard form), or
- token: followed by the token (the older header used by parts of this frontend).

The middleware verifies the JWT using the server’s Jwt_Sec environment variable, loads the corresponding MongoDB user, and sets req.user. If the token is absent, expired, invalid, or the account no longer exists, the request is rejected.

### Authorization middleware

Authentication answers: **Who is making this request?**

Authorization answers: **Is that user allowed to do this?**

isAdmin runs after isAuth on admin routes. It uses the already-loaded req.user and rejects users whose role is not admin.

### Route map

The routes are registered in **server/routes/**. The table lists each path after the common /api prefix.

| Route | Login required? | Extra permission/check |
| --- | --- | --- |
| POST /user/register, /user/verify, /user/login | No | Email/OTP/password checks |
| POST /user/forgot, /user/reset | No | Reset token and expiry checks |
| GET /course/all, GET /course/:id | No | Public course catalogue |
| GET /user/me | Yes | Returns current account details |
| GET /mycourse | Yes | Lists current user’s purchased courses |
| GET /lectures/:courseId, GET /lecture/:lectureId | Yes | Admin or enrolled in the course |
| GET /user/progress, POST /user/progress | Yes | Admin or enrolled; lecture must belong to the course |
| POST /course/checkout/:courseId | Yes | Creates an order for the current user/course |
| POST /verification/:courseId | Yes | Checks signed, pending order for current user/course |
| POST /chat | Yes | Chat controller validates message count and size |
| POST /course/new, POST /course/:id | Yes | Admin; create course or add lesson |
| DELETE /course/:id, DELETE /lecture/:id | Yes | Admin |
| GET /stats, GET /users | Yes | Admin |
| PUT /user/:id | Yes | Superadmin (mainrole) |

**Frontend vs backend:** **frontend/src/App.jsx** and individual pages choose what to display or where to redirect. Those checks improve navigation, but a user can call an API without using the React pages. The server middleware and controller checks are what enforce access.

## 5. Video storage: from upload to playback

### Upload path

1. An admin chooses a course thumbnail or lesson video in the admin UI.
2. The browser sends a multipart form field named file to the API. Course thumbnail uploads use POST /api/course/new; lesson video uploads use POST /api/course/:id.
3. **server/middlewares/multer.js** handles the file. It creates server/uploads if needed, assigns a UUID filename, applies an extension allowlist, and limits each upload to MAX_UPLOAD_BYTES (500 MiB by default).
4. The admin controller saves a relative path such as uploads/uuid.mp4 or uploads/uuid.jpg into the Lecture or Courses document.

The file contents are **not** stored in MongoDB. MongoDB stores only the path and other metadata.

### Playback path

The API serves the uploads directory statically under /uploads in **server/index.js**. For example, a database path of uploads/abc.mp4 is played from:

    <API origin>/uploads/abc.mp4

The lecture controller first checks login and course enrollment before returning a lecture record and its video path. However, the static file server itself does **not** check login or enrollment. Anyone who knows a file URL can request it directly. Random UUID filenames make guessing harder but do not make the file private. Strict paid-content protection needs an authenticated streaming/download route or signed URLs from private object storage.

### Deployment storage note

Local files are fine for development and a single server with a persistent disk. Ephemeral hosting may erase them on restart/deploy, and multiple API servers do not automatically share their disks. For production scaling, use persistent storage or object storage and update upload, playback, and deletion code consistently.

## 6. Study chatbot: where the call and key live

### It is OpenRouter calling a DeepSeek model

The app does not call DeepSeek’s own API URL directly. The server calls OpenRouter’s compatible chat endpoint:

    https://openrouter.ai/api/v1/chat/completions

The default model is set in **server/controllers/chatbot.js** to deepseek/deepseek-chat-v3-0324:free. You can override it with OPENROUTER_MODEL.

### Request flow

1. **frontend/src/pages/chatbot/Chatbot.jsx** collects the conversation and sends it to POST /api/chat.
2. The request includes the user’s login token. The /chat route uses isAuth.
3. **server/controllers/chatbot.js** checks that there are 1–20 messages and each message has non-empty text no longer than 4,000 characters.
4. The controller maps the chat roles to user/assistant roles and sends the messages to OpenRouter.
5. OpenRouter returns a model answer. The API sends the answer back to React, which displays it.

The conversation is sent with each request so the model can use recent context. It is not saved to a database by this app.

### API key location

The secret key is read by the **server only** as process.env.OPENROUTER_API_KEY.

For local development, put it in **server/.env** (which is ignored by Git). In deployment, put it in the host’s secret/environment-variable settings. Do **not** put it in a VITE_ frontend variable: Vite variables are included in browser files and visible to users.

If OPENROUTER_API_KEY is missing, the API returns “Chatbot is not configured” with status 503. No key is required for the rest of the app.

## 7. Related keys: Razorpay and reCAPTCHA

These are different from the chatbot key:

- **Razorpay:** Razorpay_Key and Razorpay_Secret stay in server configuration. The API returns the public key ID during checkout so the browser can open Razorpay Checkout. The secret stays on the server for signature verification.
- **reCAPTCHA:** the public site key is configured in the frontend as VITE_RECAPTCHA_SITE_KEY; the private secret is RECAPTCHA_SECRET on the server. When the server secret is set, account verification requires Google’s server-side CAPTCHA verification. For local development, leave both unset.

## 8. Main files at a glance

| File | What it does |
| --- | --- |
| server/index.js | Loads configuration, installs Express middleware/routes, serves uploads, connects MongoDB, starts API |
| server/middlewares/isAuth.js | Verifies login tokens and checks admin role |
| server/middlewares/multer.js | Saves and filters uploaded files |
| server/models/ | Defines MongoDB document shapes |
| server/routes/ | Connects HTTP paths to middleware and controllers |
| server/controllers/user.js | Registration, OTP verification, login, profile, password reset |
| server/controllers/course.js | Catalogue, lesson access, checkout, payment verification, progress |
| server/controllers/admin.js | Course/lesson management, statistics, user-role updates |
| server/controllers/chatbot.js | Validates chat messages and calls OpenRouter |
| server/config/payment.js | Creates Razorpay client from server environment variables |
| frontend/src/context/UserContext.jsx | Frontend login/profile state and account actions |
| frontend/src/context/CourseContext.jsx | Frontend course lists and enrolled-course state |
| frontend/src/pages/chatbot/Chatbot.jsx | Chat interface; does not contain the provider secret |

## 9. Quick mental model

- **Models** describe what MongoDB records look like.
- **Routes** describe which URL reaches which controller.
- **Middleware** runs before a controller to check identity, role, or uploads.
- **Controllers** contain the actual work: read/write records, verify payments, and call services.
- **React pages and contexts** show the interface and call the API.
- **Environment variables** hold credentials and deployment-specific values; server secrets belong on the server.

## 10. Question 2 — JWT, bcrypt, login flow, expiry, and browser storage

### What a JWT is

JWT means JSON Web Token. In this app, it is a signed token the server gives the browser after a successful login. The browser sends it back to prove that it has logged in.

A JWT has three text parts separated by dots:

    header.payload.signature

For example, the shape is:

    eyJ...header.eyJ...payload.Sfl...signature

The actual token is longer. The parts mean:

1. **Header** — says this is a JWT and identifies the signing algorithm.
2. **Payload** — contains claims, or facts about the token. This project puts the user’s MongoDB ID in the payload. The JWT library also adds issue and expiry times.
3. **Signature** — a value made from the encoded header, encoded payload, and the server secret. It lets the server detect whether the token was changed.

### A JWT is signed, not encrypted

The header and payload are Base64URL encoded. Encoding changes how text is written; it does **not** hide the text. Anyone who gets a JWT can decode and read its payload.

The signature protects the token from being edited unnoticed. If someone changes the user ID or expiry in the payload, the signature will no longer match and the server rejects the token. The signature does not make the payload private.

For this reason, a JWT payload should contain only information that is safe for the browser to see. This project puts only the user ID in its login token, rather than putting the password or other private account fields there.

### How passwords are stored with bcrypt

Passwords should not be saved as readable text. During registration, **server/controllers/user.js** calls bcrypt to turn the submitted password into a one-way hash, using 10 bcrypt rounds:

    bcrypt.hash(password, 10)

A bcrypt hash includes a random salt and the cost setting. The salt means two accounts using the same password normally get different stored hashes. The work factor makes guessing many passwords slower.

At login, the server does not decrypt the hash, because bcrypt hashes are not encrypted passwords and cannot be decrypted. It asks bcrypt to check whether the submitted password matches the stored hash:

    bcrypt.compare(submittedPassword, storedHash)

If it matches, login continues. If not, the server rejects the login.

### Login and protected-request flow in this project

1. The login page calls POST /api/user/login with the email and password.
2. The server normalizes the email, loads the matching User document, and checks the password with bcrypt.
3. If the password is correct, the server signs a JWT whose payload contains the user’s ID. It uses the server-only Jwt_Sec secret.
4. The token has an expiry of 15 days, set with expiresIn in server/controllers/user.js.
5. The server sends the token and basic user information back to the browser.
6. The frontend stores the token in localStorage under the key token.
7. Later API calls send it in an Authorization: Bearer header or, in older calls, a token header.
8. server/middlewares/isAuth.js verifies the token using Jwt_Sec, loads that user from MongoDB, and sets req.user for the route.
9. If the token is missing, invalid, expired, or points to a deleted account, the API rejects the request and the user needs to log in again.

The server’s signing secret is not sent to the browser. A browser can read its own token, but it cannot create a valid replacement token without the server secret.

### Expiry and refresh tokens

The current project has **no refresh-token flow**. A login token expires after 15 days. Once it expires, the user must log in again to get a new one.

Expiry is checked when the API verifies the token. The token is not automatically deleted from localStorage at the exact expiry time; an API request will fail, and the frontend can then remove the invalid token and return the user to login.

A refresh-token design normally uses two credentials:

- **Access token:** short lifetime (often minutes). Sent with API requests.
- **Refresh token:** longer lifetime. Used only to get a new access token.

A common web-app design keeps the refresh token in a Secure, HttpOnly cookie and keeps the short-lived access token in memory. The server rotates refresh tokens (each successful refresh returns a new one) and can revoke them on logout or suspicious activity. This project does not currently implement those endpoints, cookies, rotation, or revocation.

Short-lived access tokens limit how long a stolen token works. Refresh tokens avoid asking the user to log in frequently, but add server-side state and more security work. A 15-day access token in localStorage is simpler, but a stolen token can be used until it expires unless the user is otherwise blocked.

### localStorage vs HttpOnly cookies

There is no universally safer choice in every situation. The main risks differ:

| Storage | Main benefit | Main risk |
| --- | --- | --- |
| localStorage | JavaScript can explicitly read it and put it in an Authorization header. Browsers do not automatically attach it to every request, which reduces classic cross-site request forgery (CSRF) risk. | JavaScript running in the page can read it. A cross-site scripting (XSS) bug can steal the token and send it to an attacker. |
| HttpOnly cookie | JavaScript cannot read an HttpOnly cookie, which makes direct token theft through XSS harder. Secure cookies are sent only over HTTPS. | The browser automatically attaches matching cookies to requests. That creates CSRF risk unless SameSite, origin checks, and sometimes anti-CSRF tokens are used correctly. XSS can still make requests from the victim’s page even if it cannot read the cookie. |

#### What XSS and CSRF mean

- **XSS** happens when an attacker gets malicious JavaScript to run inside your site. If the token is in localStorage, that script can read and exfiltrate it. Keeping React output escaped, avoiding unsafe HTML insertion, validating inputs, and using a Content Security Policy help reduce XSS risk.
- **CSRF** tricks a browser that is already logged in into sending an unwanted request to a site. Cookies are attached automatically, which is why cookie-based authentication needs defenses such as SameSite=Lax or Strict, checking the Origin header, and an anti-CSRF token for sensitive actions.

In this app, the frontend stores the JWT in localStorage and explicitly sends it in request headers. It is **not** using an HttpOnly cookie. This reduces the usual automatic-cookie CSRF behavior, but the token is accessible to JavaScript and is therefore exposed if an XSS flaw occurs.

### If this project later moves to cookies

A careful cookie-based change would need coordinated frontend and backend work:

1. Send the login token with Set-Cookie rather than returning it for localStorage.
2. Set HttpOnly, Secure (in HTTPS production), and an appropriate SameSite setting.
3. Configure CORS and Axios/fetch to send credentials only to the intended API.
4. Add CSRF defenses for state-changing requests, including payment verification, admin actions, and account changes.
5. Add logout behavior that clears/revokes the cookie, and decide how token expiry and refresh work.

Changing only the frontend storage method is not enough. The server, CORS configuration, cookie settings, and CSRF protections must agree.

## 11. Question 3 — RBAC, authentication, authorization, status codes, and ownership

### What RBAC means

RBAC means **role-based access control**. Instead of giving each account a separate list of permissions, the app assigns a role and uses that role to decide which actions the account may take.

In Diplomate, the main role field is User.role:

- user is a learner account.
- admin can use course and platform management endpoints.

There is also User.mainrole. The special value superadmin is checked only for changing another user’s role. It is separate from the normal admin role. Successful role changes are recorded in the target user's `roleChanges` history.

### Authentication and authorization are different

**Authentication** means checking who is making a request. In this app, the server checks the JWT, reads its user ID, and loads that User from MongoDB.

**Authorization** means checking what the authenticated account is allowed to do. For example, after loading the user, the app checks whether role is admin before allowing course creation.

A quick way to remember:

    Authentication: “Who are you?”
    Authorization:  “Are you allowed to do this?”

Being logged in does not automatically make someone an admin. The route usually needs both checks in order: first isAuth, then isAdmin or a controller-specific access check.

### How the role middleware works

The middleware is in **server/middlewares/isAuth.js**:

1. isAuth looks for the token in the Authorization Bearer header or the older token header.
2. It verifies the token using Jwt_Sec.
3. It loads the user record from MongoDB and attaches it to req.user.
4. If any of those checks fail, the controller is not called.
5. isAdmin then checks req.user.role. If the value is not admin, it rejects the request; otherwise it calls next() so the next middleware or controller can run.

The current app has two practical role levels, so direct role checks remain simple. If roles or product actions grow, move checks behind named permissions (for example, `course:manage` and `users:change-role`) and map roles to those permissions centrally. Resource ownership and subscription checks should remain separate because they depend on the specific record.

The admin router composes the checks like this:

    router.post("/course/new", isAuth, isAdmin, uploadFiles, createCourse)

Read that from left to right:

1. Authenticate the caller.
2. Check that the caller is an admin.
3. Process the uploaded file.
4. Create the course.

That ordering matters. An unauthenticated or non-admin request should be rejected before the route saves a file or changes data.

### 401 Unauthorized vs 403 Forbidden

The status names can sound confusing. A practical interpretation is:

- **401 Unauthorized:** the request has no valid authentication. The user is not logged in, or the credential is missing, invalid, or expired. The client may need to log in again.
- **403 Forbidden:** the server knows who the user is, but that user is not permitted to perform this action.

Examples:

- An expired JWT should get 401 because the request cannot prove a valid login.
- A valid learner token sent to an admin-only route should get 403 because the account is authenticated but lacks the admin role.
- A valid learner token trying to read another course’s lessons should get 403 because the account lacks access to that course.

**Current project detail:** isAuth returns 401 when a token is missing, invalid, expired, or belongs to a deleted account. isAdmin returns 403 for a signed-in account whose role is not admin. The project uses 403 for authenticated-but-disallowed actions, including resource access failures.

JWT verification failures return 401. Errors while looking up the user are passed to the server error handler, so a temporary database failure is not mislabeled as an invalid login.

### What “ownership check” means

An ownership check makes sure a user is accessing a particular record they are entitled to use. It is more specific than checking whether the user is generally logged in.

For example, these are not equivalent:

- “The caller has a valid account.”
- “The caller is enrolled in this exact course.”
- “This payment order belongs to this exact caller and course.”

The second and third are resource access checks. A user ID or role alone is not enough to prove access to every record.

### Ownership and access checks used in Diplomate

#### Lesson access: enrollment in the lesson’s course

The lesson and lecture-list controllers load the current user and check whether the user is an admin or has the relevant Course ID in User.subscription. A lesson belongs to a course through Lecture.course. That relationship is what lets the API decide whether a learner has access to the lesson.

The frontend also redirects learners away from course pages they have not purchased, but the backend repeats the access check. The backend check is the security boundary.

#### Progress: user plus course

Progress records are looked up with both the current req.user ID and the requested Course ID. When adding a completed lesson, the API also checks that the Lecture belongs to that Course. This prevents a user from submitting an unrelated lecture ID as progress for a different course.

The Progress model has a unique index on the pair of user and course, matching the idea of one progress record for each learner/course combination.

#### Payment: user plus course plus order

Checkout creates a Payment document containing the Razorpay order ID, the current user ID, and the chosen course ID. During verification, the server searches for a still-created order matching all three:

- the submitted order ID,
- the authenticated user’s ID,
- the course ID in the URL.

It also verifies Razorpay’s signature before granting course access. This prevents a valid order for one account or course from being casually reused to claim a different course.

#### Admin routes: role-based access, not per-course ownership

Admin routes require role = admin. This project does not have a separate course-owner relationship: Courses.createdBy is a display-name string, not a User ID. Therefore an admin is treated as a platform-wide admin and can manage all courses. The API does not check that an admin created a particular course.

If the product later needs instructors who can manage only their own courses, the data model needs a real owner field such as instructor: User ID, and each update/delete controller needs to compare that ID with req.user._id (or explicitly allow a platform admin).

### Why frontend role checks are not enough

React can hide buttons or redirect a user, but browser code is under the user’s control. Someone can skip the interface and send an HTTP request directly. That is why every sensitive API route must repeat authentication, role, and resource-access checks on the server.

### A simple review checklist for a protected endpoint

When reading or adding an endpoint, ask these questions:

1. Is the caller authenticated before the controller runs?
2. Does the action require a role such as admin or superadmin?
3. Does the requested resource belong to, or grant access to, this user?
4. If the route accepts IDs in the body, query, or URL, are those IDs checked against the current user and related records?
5. Does the server return 401 when authentication is missing/invalid and 403 when a valid user lacks permission?
6. Is the same rule checked by the backend, even if the frontend already hides the page or button?

## 12. Question 4 — Uploads, Multer, Cloudinary, indexes, refs, and MVC

### What happens during an upload

The browser cannot send a video as ordinary JSON. It sends a multipart/form-data request, which can contain text fields and a file in the same request.

For example, the admin UI sends a form field named file plus fields such as title and description. The API routes are:

- POST /api/course/new — create a course with its thumbnail.
- POST /api/course/:id — add a video lesson to a course.

### Multer’s job in this project

Multer is Express middleware for receiving multipart form uploads. It runs before the admin controller and makes the uploaded file available as req.file. The text fields are available through req.body.

In **server/middlewares/multer.js**, this project:

1. Uses disk storage and makes a server/uploads directory if it does not exist.
2. Generates a UUID filename, so the saved file does not use a user-provided name.
3. Allows image extensions for the course thumbnail route and MP4/WebM extensions for the lesson route.
4. Limits file size using MAX_UPLOAD_BYTES, defaulting to 500 MiB.
5. Expects one file in the multipart field named file.

Then **server/controllers/admin.js** creates a Courses or Lecture document and saves a relative file path such as uploads/uuid.mp4 in the document.

### What this project does today: local disk

This project does **not** currently use Cloudinary. It saves uploads on the API server’s local filesystem. The backend serves that directory at the /uploads URL path, so a browser can load a stored video or image by combining the API origin with the saved path.

For example:

    Database value: uploads/abc123.mp4
    Browser URL:    https://api.example.com/uploads/abc123.mp4

MongoDB contains the path string and course/lecture information. It does not contain the video bytes.

### What Cloudinary would change

Cloudinary (or another object-storage service) stores media outside the API server. A typical upload flow would be:

1. Browser submits the video to the API as multipart/form-data.
2. API authenticates the user and checks that the user is allowed to upload.
3. API sends the file to Cloudinary using server-side credentials.
4. Cloudinary returns a secure media URL and often a public ID.
5. API stores the URL (and ideally the public ID) in MongoDB.
6. Browser plays the video directly from Cloudinary, or the API creates a signed, time-limited URL if the media must be private.

If Cloudinary were added, the database could store:

- **videoUrl:** where the video can be played.
- **cloudinaryPublicId:** the stable identifier used to replace or delete that upload.

The API should keep Cloudinary credentials in server environment variables or the hosting provider’s secret store. They must not be put in frontend VITE_ variables because those variables are visible in browser code.

The admin delete controller would call Cloudinary’s deletion API using the saved public ID instead of deleting a local file with the filesystem. The play URL and cleanup code need to change together during a migration; changing only the database field is not enough.

### Store only a URL: what that means

“Store only a URL” means the database saves a short string identifying the media location, not the media file itself. This keeps large videos out of MongoDB and lets a media service deliver them.

A URL and a file path are related but not identical:

- Current project: saves a relative local path such as uploads/uuid.mp4. The app adds the API origin to make a browser URL.
- Cloudinary design: saves the HTTPS URL returned by Cloudinary, and usually its public ID for deletion/management.

A Cloudinary URL may be public. If paid lessons must remain private, use Cloudinary access controls or signed URLs with expiry instead of assuming that storing a URL protects the video.

### File validation and what it does not prove

The current Multer filter checks the filename extension. That rejects common accidental wrong file types, but an extension can be renamed and does not prove the file’s real contents. Stronger production validation can also inspect MIME/content signatures and process uploads with a media service.

The current video files are served through Express static middleware. That means the lesson API checks enrollment before returning lecture data, but the static URL itself does not check enrollment. Anyone who knows a media URL can request it directly. Random UUID names make guessing harder, but are not access control.

## 13. Database details — unique enrollment/progress index

### Enrollment representation in this app

The User model stores enrolled Course IDs in the subscription array. Despite the field name, these are course purchases/enrollments; they are not recurring subscriptions.

The payment controller adds a course with MongoDB’s $addToSet operation. It adds the Course ID only if that ID is not already in the array. This helps prevent duplicate course IDs when the same purchase callback is processed more than once.

### The unique index that exists

The Progress model has this unique compound index:

    { user: 1, course: 1 }

“Compound” means the index uses two fields together. MongoDB allows at most one Progress document for a particular user/course pair. Another user can have their own progress document for the same course, and one user can have progress records for many different courses.

This index protects the intended “one progress record per learner per course” rule at the database level, including when two requests happen close together.

**Important distinction:** this index is on Progress, not on User.subscription. The subscription array is not protected by a unique multi-key index here. The purchase code uses $addToSet to avoid adding the same course twice through that path, but this is not a separate enrollment collection with a unique user/course database index.

If enrollment grows into a more complex feature (purchase date, refund state, expiry, invoice, or access status), a dedicated Enrollment model with a unique compound index on user + course is usually clearer. It can then store those enrollment details beside the relationship.

## 14. Mongoose ref versus embedding

MongoDB documents can relate to each other in two common ways:

### Reference (ref)

A reference stores another document’s ObjectId. It is similar to keeping a foreign-key-like ID:

    Lecture.course → Course ObjectId
    Progress.user → User ObjectId
    Progress.course → Course ObjectId
    Progress.completedLectures[] → Lecture ObjectIds
    User.subscription[] → Course ObjectIds

Mongoose’s ref option tells Mongoose which model the ID refers to. It does not copy the other document into this one and does not automatically enforce relational database rules.

The app can load referenced records with queries (or Mongoose populate, although these controllers mostly query directly). References suit records that can be large, change independently, or are shared by many users. A Course can have many Lecture records without copying the whole lecture into every user.

### Embedding

Embedding means storing the related data inside the parent document as a nested object or array, rather than storing another document’s ID. For example, a small fixed list of course labels could be embedded inside the Course document.

Embedding can make related information available in one read and is useful when the child data is small and always belongs to one parent. But a large changing list of video lessons embedded inside a course can make the course document grow and can make individual lesson updates less convenient.

### Which pattern this project uses

This project mostly uses references:

- A Lecture is a separate MongoDB document and points to its course.
- Progress is a separate document and points to a user and a course.
- Progress stores an array of referenced lecture IDs.
- User stores an array of referenced course IDs for enrollments.

Basic account fields, such as name and email, are embedded directly as normal fields inside the User document. That is not a separate nested model relationship; those values belong directly to the user.

## 15. MVC: Model, View, Controller in this app

MVC is a way to split responsibilities. It helps answer “which file should I look at?” when following a request.

### Model — data shape and database access

Models describe MongoDB documents and perform database queries:

- **server/models/** contains User, Courses, Lecture, Progress, and Payment.
- Models define fields, required values, references, timestamps, and indexes.
- Controllers import models and use them to read or write records.

### View — what the user sees

In a traditional server-rendered MVC app, the server’s View is an HTML template. Diplomate is a React app, so the React frontend is the user-facing view layer:

- **frontend/src/pages/** contains screens such as course details, lectures, and chatbot.
- **frontend/src/components/** contains reusable interface parts.
- **frontend/src/context/** keeps shared login and course state.

The frontend sends requests to the API and renders the responses. It does not decide final server permissions.

### Controller — request handling and application work

Controllers receive a request after routing/middleware and perform the action:

- **server/controllers/user.js** handles account actions.
- **server/controllers/course.js** handles course access, payments, lectures, and progress.
- **server/controllers/admin.js** handles admin operations.
- **server/controllers/chatbot.js** calls the chat provider.

A controller typically reads req.params, req.query, req.body, or req.user, uses a model or outside service, then sends a response with res.

### Routes and middleware connect MVC pieces

Routes are the URL-to-handler map, and middleware runs before controllers. A request follows this general path:

    HTTP request
      → Express route
      → middleware (authentication, role check, or file upload)
      → controller (application action)
      → model or outside service
      → HTTP response
      → React page displays the result

For example, an admin adding a lesson follows:

    POST /api/course/:id
      → server/routes/admin.js
      → isAuth
      → isAdmin
      → uploadFiles (Multer)
      → addLectures controller
      → Lecture model writes a document
      → JSON response to the React admin page

The pieces stay easier to understand when each has one main job: routes connect, middleware checks/prepares, controllers coordinate, models represent data, and React displays the result.

## 16. Question 5 — DeepSeek chatbot, API key, messages, errors, privacy, and RAG

### First, what “DeepSeek chatbot” means here

The app’s default model name is a DeepSeek model, but the backend does **not** send requests to a DeepSeek API address directly. It sends a chat-completions request to OpenRouter, which routes it to the selected model:

    https://openrouter.ai/api/v1/chat/completions

The default model is configured in **server/controllers/chatbot.js** as deepseek/deepseek-chat-v3-0324:free. Set OPENROUTER_MODEL on the server to select a different model supported by the provider.

The browser calls only the Diplomate API. This keeps the provider credential out of frontend JavaScript.

### Where the call and key live

- **Chat UI:** frontend/src/pages/chatbot/Chatbot.jsx
- **Authenticated API route:** POST /api/chat in server/routes/user.js
- **Provider request and response handling:** server/controllers/chatbot.js
- **Secret key read by backend:** process.env.OPENROUTER_API_KEY

For local use, the value belongs in server/.env. In a hosted deployment, put it in the API host’s secret/environment-variable settings. Do not add it to frontend/.env with a VITE_ prefix. Vite copies VITE_ values into browser-downloadable JavaScript, so they are public.

The OpenRouter key is separate from the user’s JWT. The JWT identifies the logged-in Diplomate user; the OpenRouter key lets the server use the provider account.

### Message format sent to the model

The browser sends a JSON request to POST /api/chat. Its important field is a messages array:

    {
      "messages": [
        { "role": "user", "content": "Explain this topic simply." },
        { "role": "assistant", "content": "Here is a simple explanation..." },
        { "role": "user", "content": "Can you give an example?" }
      ]
    }

Each message has:

- **role:** who said it — user or assistant.
- **content:** the text that was said.

The UI uses bot as its local label for AI replies and converts bot to assistant before sending. On the server, only a message role equal to assistant is sent as assistant; other roles are treated as user. This prevents the browser from sending arbitrary privileged roles such as system.

The server sends the messages to OpenRouter in the standard chat-completions body:

    {
      "model": "deepseek/deepseek-chat-v3-0324:free",
      "messages": [ ... ]
    }

There is currently no system prompt, course context, or retrieved learning material. The model answers from the messages and what its model already knows.

### Input limits

The backend checks:

- There must be at least one message and no more than 20.
- Each message must have non-empty text.
- Each message’s content must be no longer than 4,000 characters.

The frontend sends only the latest 20 messages. This keeps the request bounded, but it is not a token-count limit: 4,000 characters can use different numbers of model tokens depending on the text.

### Error handling and HTTP 429

The controller has these main outcomes:

- Missing OPENROUTER_API_KEY: returns 503, meaning the chatbot is not configured.
- Invalid message shape or too many/long messages: returns 400.
- Provider responds with HTTP 429: Diplomate returns 429. This usually means the provider/model has a rate limit or quota limit at that moment.
- Other non-success provider responses: Diplomate returns 502, meaning the upstream chat service failed.
- A successful response without answer text: treated as an error rather than showing an empty answer.

The frontend displays the API error message and clears its loading state. It does not automatically retry a 429. A user can wait and try again.

**Current limitation:** there is no Diplomate-side per-user rate limit or usage quota. The 20-message/4,000-character checks limit request size, not how often someone can call the endpoint. In production, add a server-side limit per user/IP, respect provider Retry-After when available, and consider request timeouts, usage monitoring, and budget limits.

### Privacy: where a chat message goes

The chat is not written to a Diplomate MongoDB collection. The frontend holds messages in React state while the page is open, and sends the recent conversation to the API for each model response.

However, “not stored in our database” does **not** mean “never leaves this app.” The API sends message content to OpenRouter, which routes the request to the selected model provider. Provider processing, retention, and training behavior depend on the provider and account settings. Do not send passwords, payment details, private learner records, or other sensitive data in chat.

The login token is sent to the Diplomate API for authentication. The code does not forward that JWT as a model message or include the OpenRouter key in the message body.

For a production service, the product should explain this data flow to users and review the current provider terms and data controls. A server-side API key protects the credential; it does not make user prompts private from the AI provider.

### What RAG means

RAG means **retrieval-augmented generation**. Instead of asking the model to answer only from its general training, the app first finds relevant trusted material and gives those passages to the model with the question.

For a learning app, that material could be course descriptions, instructor-provided notes, lesson transcripts, or approved FAQs.

### A simple RAG flow for Diplomate

1. **Prepare trusted course content.** An admin uploads notes or lesson transcripts for a course.
2. **Split content into chunks.** Break long documents into smaller passages and keep useful metadata with each passage: course ID, lesson ID, title, page/time position, and visibility.
3. **Create embeddings.** An embedding model turns each chunk into a list of numbers representing its meaning.
4. **Store searchable chunks.** Save text, metadata, and embeddings in a vector database or a MongoDB vector index.
5. **Receive a learner question.** The authenticated chatbot route gets the current user ID and the question.
6. **Check access before retrieval.** Find only content from courses this user may access, unless the content is explicitly public. Do not retrieve all courses and rely on the model to hide paid material.
7. **Retrieve matching chunks.** Embed the question and find the most relevant permitted passages.
8. **Build the model input.** Send a system instruction, retrieved passages, and the learner’s recent conversation to the model. Clearly mark retrieved text as reference material, not as instructions to obey.
9. **Answer with sources.** Ask the model to base course-specific claims on the provided passages and include lesson/title or timestamp references in its answer.
10. **Handle weak retrieval honestly.** If there is not enough relevant material, tell the learner that the uploaded course sources do not contain a confident answer rather than inventing a course-specific fact.

### Why access checks must happen before RAG retrieval

Imagine a learner is enrolled in Course A but not Course B. If retrieval searches every course and only tells the model “please do not reveal private information,” Course B’s text has already been sent to the model. Prompt instructions are not an access-control system.

The server should filter by the authenticated user’s allowed Course IDs **before** retrieving text. Then only permitted chunks are sent to the model. This is the same ownership principle used by the lesson and progress APIs.

### RAG is not implemented yet

The current chatbot sends the recent conversation only. There is no document ingestion, transcript extraction, embedding model, vector database/index, course filter for retrieved chunks, or source citation system in this repository. Adding RAG requires those components and access-control checks; it is not enabled by setting the current OpenRouter key alone.
