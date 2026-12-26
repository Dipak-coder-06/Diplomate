# AWS Free Tier Deployment Guide

This guide deploys Diplomate on **one EC2 instance** using the repository's Docker Compose setup. Nginx serves the React app and proxies `/api` and `/uploads` to Express. MongoDB is hosted separately (use a MongoDB provider's free shared tier if available to your account).

This is a low-cost learning or small demo setup. A free-tier label does not mean every account, region, resource, or usage is free. Check the Free Tier and credits pages in your AWS Billing console before launching resources. AWS currently has different offers for accounts created before and after July 15, 2025; new Free plan accounts can use eligible services for up to 6 months or until credits are consumed, whichever happens first. [AWS Free Tier FAQ](https://aws.amazon.com/free/free-tier-faqs/) · [EC2 Free Tier usage](https://docs.aws.amazon.com/us_en/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html)

## What you will create

- One eligible small EC2 instance running the API and frontend containers.
- Persistent upload files on the instance's EBS root volume, in `/srv/diplomate/uploads`.
- A MongoDB database outside EC2.
- A public IPv4 address and inbound HTTP access for the demo.

The included Compose setup listens on HTTP port 80. **Do not use the HTTP-only setup for real accounts, passwords, or payments.** HTTPS options are described in [Enable HTTPS](#9-enable-https-before-real-users). A domain name may have a separate registration cost.

## 1. Check your AWS Free Tier eligibility and costs

1. Sign in to the AWS account you plan to use and open **Billing and Cost Management → Free Tier** (and **Credits** for newer accounts).
2. Confirm the account plan, remaining credits, expiration date, and the eligible EC2 instance types and storage for your selected region.
3. Set a billing alert or budget in **Billing → Budgets**. A budget alert is not a hard spending cap.
4. For the instance, choose a type explicitly marked **Free tier eligible** in the launch wizard. AWS currently lists several eligible types, but availability and coverage depend on the account and region. Do not assume a `t2.micro` or `t3.micro` is free without checking the account's Free Tier panel.
5. Do not create an ALB, NAT Gateway, paid database, Elastic IP, or extra EBS volume for the basic demo. These can add charges. Public IPv4, data transfer, snapshots, and services outside your account's offer may also incur charges.

AWS says new customers may receive up to $200 of credits, and the Free plan can end after 6 months or when credits run out. Existing/older accounts can have different legacy benefits. Review AWS's current [Free Tier FAQ](https://aws.amazon.com/free/free-tier-faqs/) and [EC2 Free Tier usage page](https://docs.aws.amazon.com/us_en/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) before proceeding.

## 2. Create a MongoDB database

The application needs a MongoDB connection string in `server/.env`. A MongoDB Atlas shared/free cluster is one possible option if it is available in your region and still meets your needs; check its current limits and terms.

1. Create a database and a dedicated database user. Use a unique password.
2. In the database network access settings, allow connections from the EC2 instance's public IP. For a demo, you can add the current address as a `/32`; do not allow `0.0.0.0/0`.
3. Copy the MongoDB connection string. Replace the username, password, and database name with the values you created. URL-encode special characters in the password.
4. Keep the connection string private. Do not paste it into source control, a screenshot, or a frontend `VITE_*` setting.

## 3. Launch the EC2 instance

In the AWS Console, open **EC2 → Instances → Launch instances**:

1. Name it `diplomate-demo`.
2. Select a current Ubuntu LTS AMI or Amazon Linux 2023 AMI marked eligible for your account. Select the architecture that matches the eligible instance type.
3. Choose one instance type marked Free Tier eligible in your account. The app's two images are built on the instance, so a very small instance may need swap space and can build slowly.
4. Create or select a key pair and download it. Keep it private.
5. Create a security group with:
   - SSH (TCP 22) from **My IP** only.
   - HTTP (TCP 80) from `0.0.0.0/0` for the demo.
   - No inbound rule for port 5000.
   - Do not add an IPv6 `::/0` rule unless you intend to serve IPv6 too.
6. Keep the root EBS volume within the storage allowance shown in your account's Free Tier panel. Do not enable paid provisioned IOPS or throughput.
7. Launch the instance. Wait until it is running and both status checks pass. Copy its public IPv4 address.

The Compose configuration maps the instance's port 80 to Nginx. The API's port 5000 is reachable only inside the Docker network.

## 4. Install Docker and Compose

Connect using the SSH instructions shown by the EC2 console. For Ubuntu, run:

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

Log out and reconnect so the group change takes effect, then check:

```bash
docker --version
docker compose version
```

If your Ubuntu image does not provide the Compose v2 package, follow Docker's current [Compose plugin installation instructions](https://docs.docker.com/compose/install/linux/). For Amazon Linux 2023, follow AWS's [Docker installation instructions](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-docker.html), then install the Compose plugin using Docker's RPM instructions.

## 5. Get the project onto EC2

Use your repository URL in place of the example below. If the repo is private, use a secure access method; do not put a personal access token in the clone URL or shell history.

```bash
git clone <YOUR_REPOSITORY_URL> diplomate
cd diplomate
```

If you upload a ZIP instead, copy it to the instance and extract it. Confirm that the root `docker-compose.yml`, `.env.example`, and `server/` and `frontend/` directories are present.

## 6. Prepare persistent uploads

The API writes course thumbnails and videos under `/app/uploads` in its container. Compose mounts a host directory there. Use a directory on the EC2 root EBS volume:

```bash
sudo mkdir -p /srv/diplomate/uploads
sudo chown -R 1000:1000 /srv/diplomate/uploads
```

The current Compose default points at `./server/uploads`; configure the EBS-backed path in the root `.env` in the next step. Do not use instance-store storage for uploads. Root EBS survives a stop/start, but deleting the instance or its root volume can delete those files. Download important files or create EBS snapshots; snapshots can cost money and may not fit your free allowance.

## 7. Configure secrets and public origin

From the repository root:

```bash
cp .env.example .env
cp server/.env.example server/.env
chmod 600 .env server/.env
```

Edit the root `.env`:

```dotenv
PUBLIC_ORIGIN=http://EC2_PUBLIC_IPV4
UPLOADS_DIR=/srv/diplomate/uploads
```

For example, `PUBLIC_ORIGIN=http://203.0.113.10`. Replace the sample address with the instance's actual public IPv4.

Edit `server/.env`. At minimum, set:

```dotenv
NODE_ENV=production
PORT=5000
DB=mongodb+srv://DB_USER:URL_ENCODED_PASSWORD@YOUR_CLUSTER/DATABASE_NAME?retryWrites=true&w=majority
Jwt_Sec=GENERATE_A_UNIQUE_SECRET_AT_LEAST_32_CHARACTERS
Activation_Secret=GENERATE_A_DIFFERENT_SECRET_AT_LEAST_32_CHARACTERS
Forgot_Secret=GENERATE_ANOTHER_SECRET_AT_LEAST_32_CHARACTERS
Gmail=YOUR_SMTP_LOGIN
Password=YOUR_SMTP_APP_PASSWORD
frontendurl=http://EC2_PUBLIC_IPV4
CORS_ORIGINS=http://EC2_PUBLIC_IPV4
MAX_UPLOAD_BYTES=524288000
```

Use the same exact origin value in `PUBLIC_ORIGIN`, `frontendurl`, and `CORS_ORIGINS`. There must be no trailing slash. Compose overrides `frontendurl` and `CORS_ORIGINS` with `PUBLIC_ORIGIN` at runtime, so the root `.env` value is authoritative for those two variables.

Generate each JWT secret independently, for example with `openssl rand -base64 48`, and paste the three different outputs into the three secret fields. Never use these example placeholders. Add optional integration variables only when configured:

- `Razorpay_Key` and `Razorpay_Secret`: leave out for a demo without payments; use live keys only after HTTPS is enabled.
- `OPENROUTER_API_KEY` and optionally `OPENROUTER_MODEL`: omit to leave study chat responses disabled.
- `RECAPTCHA_SECRET`: set only when the matching frontend site key is configured.
- SMTP credentials: required by the current API startup validation for email verification and password reset.

The frontend uses same-origin API calls in production. Do not set `VITE_API_URL` to localhost for this deployment.

## 8. Build and start

Run from the repository root:

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 api web
```

The first build downloads Node and Nginx images and installs dependencies. On a small instance this can take several minutes. If the build is killed for lack of memory, stop the build, add temporary swap space or build the images elsewhere and transfer them; swap uses disk and can slow the instance. Do not upgrade to a larger non-eligible instance without checking the cost first.

Open `http://EC2_PUBLIC_IPV4/health`. The expected response is `{"status":"ok"}`. Then check:

1. `http://EC2_PUBLIC_IPV4/` loads the app.
2. A React route such as `/courses` loads directly after refresh.
3. Browser developer tools show successful `/api/...` requests without CORS errors.
4. Admin uploads work, thumbnails load from `/uploads/...`, and lesson videos play through their short-lived authorized URLs.

If startup fails, inspect `docker compose logs --tail=200 api`. Common causes are a wrong MongoDB URL, MongoDB network access not allowing the instance address, missing SMTP values, or JWT secrets that are too short or repeated.

## 9. Enable HTTPS before real users

The direct EC2 instructions above expose HTTP. Credentials, session tokens, reset tokens, and payment data should not travel over plain HTTP.

For HTTPS, use a domain name and terminate TLS in front of the instance. Options include:

1. **Application Load Balancer with ACM certificate:** update the EC2 security group so port 80 accepts traffic only from the ALB security group; configure an HTTPS listener with an ACM certificate and forward to instance port 80; set the health check to `/health`; point the domain to the ALB. AWS advertises a limited ALB free offer for some new accounts, but account age, account plan, region, hours, LCU usage, data, and other resources affect eligibility and cost. Check [current ELB pricing and Free Tier terms](https://aws.amazon.com/elasticloadbalancing/pricing/) before creating it. Do not assume this is free.
2. **TLS proxy on the instance:** install and configure a maintained reverse proxy such as Caddy with a domain pointing to the instance, and expose ports 80/443. This avoids an ALB but requires extra host configuration, and the domain/provider can cost money.

After DNS and TLS are working, set `PUBLIC_ORIGIN`, `frontendurl`, and `CORS_ORIGINS` to `https://your-domain.example`, then restart with `docker compose up -d`. Retest login, password reset links, uploads, and checkout. Keep port 5000 closed publicly.

## 10. Update the app

Before updating, preserve `.env`, `server/.env`, and `/srv/diplomate/uploads`. From the repository directory:

```bash
git pull
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 api web
```

If you need to roll back, check out the previous known-good revision and run `docker compose up -d --build` again. Do not run `docker compose down -v` as a routine update command.

## 11. Stop, remove, or recover

- To stop containers while keeping images and uploads: `docker compose stop`.
- To start them again: `docker compose start`.
- To remove containers but keep the bind-mounted uploads: `docker compose down`.
- To delete the EC2 instance, first copy important uploads and back up the database. Check the EC2 termination setting for the root EBS volume; terminating with **Delete on termination** enabled removes the upload files.
- Before removing any AWS resource, review the current Free Tier usage and billing console. Storage, snapshots, public IPv4, data transfer, domains, and optional networking services can have charges.

## Limits of this Free Tier setup

- One EC2 instance is a single point of failure and is not a high-availability production design.
- The API's local upload storage is not shared across instances. Scaling requires moving uploads to object storage and changing upload/deletion handling.
- AWS Free Tier and credits change over time and vary by account. A launch wizard's “Free tier eligible” label does not cover unrelated resources or usage outside the offer.
- MongoDB, domain names, SMTP, Razorpay, and OpenRouter have their own providers, limits, and costs.

