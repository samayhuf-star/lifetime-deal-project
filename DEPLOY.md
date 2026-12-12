> **LEGACY EC2 PATH: only for the old single-server setup. The current deploy target is AWS Amplify, see docs/AMPLIFY_DEPLOY.md.**

# Deploying to one EC2 server (Ubuntu 22.04 or 24.04)

Everything runs on one EC2 instance: Next.js app (PM2), PostgreSQL, Nginx with a free Let's Encrypt
certificate. S3, SES, Bedrock and CloudWatch are AWS services. The only outside service is Stripe.

Replace `YOUR_DOMAIN` everywhere. Commands marked **[server]** run on the EC2 instance.

## 0. Before you start (once, on your own computer)

1. Make the database migrations and **commit them** to git. The server only applies committed migrations.
   ```bash
   npx prisma migrate dev --name init --create-only   # first time only; later changes: use another --name
   npm run db:add-checks                              # adds the price caps to that migration
   npx prisma migrate dev
   git add prisma/migrations && git commit -m "Add migrations"
   ```
2. Push the code to a private Git repository the server can read (deploy key or token).

## 1. AWS setup

1. **EC2**: Ubuntu, `t3.small` or bigger, 20 GB disk. Give it an **Elastic IP**.
   Security group: allow 22 (your IP only), 80 and 443 (everyone). Do **not** open 3000 or 5432.
2. **DNS**: create an `A` record `YOUR_DOMAIN` pointing to the Elastic IP.
3. **IAM role** attached to the instance (so no AWS keys are stored on the server). Allow:
   - `ses:SendEmail`, `ses:SendRawEmail`
   - `bedrock:InvokeModel` (and `bedrock:Converse` if listed in your region)
   - `s3:PutObject` on the backup bucket
   - CloudWatch agent: the AWS managed policy `CloudWatchAgentServerPolicy`
4. **SES**: verify your domain (or the sending address). New accounts are in sandbox mode: request
   production access, otherwise you can only email verified addresses.
5. **Bedrock**: in the console go to *Bedrock → Model access* and enable the model you want. Put its id in `BEDROCK_MODEL_ID`.
6. **S3 bucket for backups** (private, e.g. `lifetime-deals-backups`). Add a lifecycle rule to delete files under `postgres/` after 30 days.

## 2. Install software [server]

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install nginx postgresql postgresql-contrib git build-essential unzip curl certbot python3-certbot-nginx
sudo snap install aws-cli --classic

# Node 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs

# PM2
sudo npm install -g pm2
node -v    # should print v22.x
```

## 3. Database [server]

```bash
sudo -u postgres psql <<'SQL'
CREATE USER lifetime WITH PASSWORD 'CHANGE_THIS_LONG_PASSWORD';
CREATE DATABASE lifetime_deals OWNER lifetime;
SQL
```
Postgres listens on localhost only by default. Keep it that way.

## 4. Get the code and settings [server]

```bash
sudo mkdir -p /srv/lifetime-deals /var/log/lifetime-deals
sudo chown -R ubuntu:ubuntu /srv/lifetime-deals /var/log/lifetime-deals
git clone YOUR_REPO_URL /srv/lifetime-deals
cd /srv/lifetime-deals
cp .env.example .env
chmod 600 .env
nano .env
```

Fill in `.env`:

| Variable | Value |
|---|---|
| `DATABASE_URL` | `postgresql://lifetime:CHANGE_THIS_LONG_PASSWORD@localhost:5432/lifetime_deals?schema=public` |
| `APP_URL` | `https://YOUR_DOMAIN` (no trailing slash) |
| `SESSION_SECRET` | output of `openssl rand -hex 32` |
| `AWS_REGION` | your region, e.g. `us-east-1`. Leave `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` **empty** (the instance role is used) |
| `SES_FROM_EMAIL` | a verified sender, e.g. `no-reply@YOUR_DOMAIN` |
| `BEDROCK_MODEL_ID` | the enabled model id |
| `S3_BUCKET` | bucket for images (later use) |
| `BACKUP_BUCKET` | the backup bucket name |
| `STRIPE_SECRET_KEY` | live secret key `sk_live_...` (use `sk_test_...` while testing) |
| `STRIPE_WEBHOOK_SECRET` | from step 7 below |
| `STRIPE_PUBLISHABLE_KEY` | `pk_...` |
| `EMAIL_MODE` | **delete this line** (it must not exist in production) |

## 5. Build and start [server]

```bash
cd /srv/lifetime-deals
npm ci
npx prisma migrate deploy
npm run build
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup systemd     # run the command it prints, then: pm2 save
```
Check: `curl -I http://127.0.0.1:3000` should answer `200`.

Create your admin: open the site, log in once with your email, then
```bash
npm run make-admin -- you@yourcompany.com
```
(Do **not** run the seed in production: it creates test accounts.)

## 6. Nginx and HTTPS [server]

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/lifetime-deals
sudo sed -i 's/YOUR_DOMAIN/your-real-domain.com/' /etc/nginx/sites-available/lifetime-deals
sudo ln -s /etc/nginx/sites-available/lifetime-deals /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

sudo certbot --nginx -d your-real-domain.com --redirect -m you@yourcompany.com --agree-tos -n
sudo systemctl status certbot.timer     # renewal runs automatically
```
Open `https://your-real-domain.com`: the site loads with a padlock.

## 7. Stripe

In the Stripe dashboard:
1. *Developers → Webhooks → Add endpoint*: URL `https://your-real-domain.com/api/webhooks/stripe`.
   Events: `checkout.session.completed` and `charge.dispute.created`.
2. Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`, then `pm2 reload ecosystem.config.cjs --update-env`.
3. Turn on **Connect** (Express accounts). Vendors set up payouts from their dashboard.
4. Test the whole flow in Stripe **test mode** first (see `docs/E2E_TEST.md`), then switch the keys to live.

## 8. Daily jobs [server]

```bash
crontab -e
```
Add (times are server time, UTC by default):
```
# Daily job: release due payouts, mark affiliate earnings payable, email admins the monitoring list
0 3 * * *  cd /srv/lifetime-deals && /usr/bin/npm run daily >> /var/log/lifetime-deals/daily.log 2>&1
# Daily database backup to S3
30 2 * * * /srv/lifetime-deals/scripts/backup-db.sh >> /var/log/lifetime-deals/backup.log 2>&1
# Catch AI checks that were interrupted by a restart
*/30 * * * * cd /srv/lifetime-deals && /usr/bin/npm run ai-check -- --stuck >> /var/log/lifetime-deals/ai-check.log 2>&1
```
```bash
chmod +x scripts/backup-db.sh scripts/deploy.sh
./scripts/backup-db.sh                  # run once by hand and check the file appears in S3
npm run daily -- --dry                  # run once by hand: shows what the daily job would do
```
**Restore a backup** (on an empty database):
```bash
aws s3 cp s3://BACKUP_BUCKET/postgres/FILE.sql.gz - | gunzip | psql "postgresql://lifetime:PASSWORD@localhost:5432/lifetime_deals"
```
Test a restore once before you need it.

## 9. Logs and monitoring (CloudWatch)

Install the agent ([server]; for ARM instances such as t4g use `arm64` instead of `amd64`):
```bash
wget https://amazoncloudwatch-agent.s3.amazonaws.com/ubuntu/amd64/latest/amazon-cloudwatch-agent.deb
sudo dpkg -i -E ./amazon-cloudwatch-agent.deb
```
Save this as `/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json`:
```json
{
  "logs": { "logs_collected": { "files": { "collect_list": [
    { "file_path": "/home/ubuntu/.pm2/logs/*.log", "log_group_name": "lifetime-deals/app", "log_stream_name": "{instance_id}" },
    { "file_path": "/var/log/nginx/error.log",     "log_group_name": "lifetime-deals/nginx", "log_stream_name": "{instance_id}" },
    { "file_path": "/var/log/lifetime-deals/*.log", "log_group_name": "lifetime-deals/jobs", "log_stream_name": "{instance_id}" }
  ] } } }
}
```
Start it:
```bash
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json -s
```
Then in CloudWatch create an alarm on the `lifetime-deals/jobs` log group for the text `FAILED`
(the daily job prints it when a payout transfer fails) and one on the instance's `StatusCheckFailed` metric.

## 10. Updating the site later [server]

```bash
cd /srv/lifetime-deals && ./scripts/deploy.sh
```

## Checklist: "site runs on my domain with HTTPS"

- [ ] `https://your-real-domain.com` loads, padlock shown, `http://` redirects to `https://`
- [ ] Log in with an emailed code (real email arrives through SES)
- [ ] `pm2 status` shows `lifetime-deals` online; it survives `sudo reboot`
- [ ] A Stripe test purchase creates an order (webhook works)
- [ ] `npm run daily -- --dry` runs without errors
- [ ] A backup file is in the S3 bucket
