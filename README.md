# ⚡ XTRADE — Digital Trading Platform
**Domain:** xtradew.online

---

## 📁 FILES INCLUDED
```
xtrade/
├── server.js              ← Main backend server
├── package.json           ← Node.js dependencies
├── database.sql           ← MySQL database schema
├── .env.example           ← Environment config template
├── config/db.js           ← Database connection
├── middleware/auth.js     ← JWT authentication
├── routes/
│   ├── auth.js            ← Register / Login
│   ├── user.js            ← Profile, Dashboard
│   ├── markets.js         ← Market prices
│   ├── trades.js          ← Place trades
│   ├── withdrawals.js     ← Withdrawal requests
│   ├── kyc.js             ← KYC document upload
│   └── admin.js           ← Full admin control
└── public/
    ├── index.html         ← User trading panel
    ├── admin.html         ← Admin dashboard
    └── js/api.js          ← Frontend API client
```

---

## 🚀 HOSTING SETUP (Step by Step)

### STEP 1 — Upload Files
Upload ALL files to your hosting root folder (e.g. `/home/username/xtradew.online/`)

### STEP 2 — Create MySQL Database
1. Login to your hosting **cPanel**
2. Go to **MySQL Databases**
3. Create a new database: `xtrade_db`
4. Create a database user with a strong password
5. Assign the user to the database (All Privileges)
6. Open **phpMyAdmin**, select `xtrade_db`
7. Click **Import** → upload `database.sql` → click Go

### STEP 3 — Configure Environment
```bash
cp .env.example .env
nano .env   # or edit via cPanel File Manager
```

Fill in your values:
```env
PORT=3000
NODE_ENV=production

DB_HOST=localhost
DB_PORT=3306
DB_USER=your_cpanel_db_user
DB_PASSWORD=your_db_password
DB_NAME=xtrade_db

JWT_SECRET=any_long_random_string_minimum_64_characters_here
JWT_EXPIRES_IN=7d

ADMIN_EMAIL=admin@xtradew.online
ADMIN_PASSWORD=Admin@123456
ADMIN_NAME=Super Admin

SITE_NAME=Xtrade
SITE_URL=https://xtradew.online
```

### STEP 4 — Install Dependencies
SSH into your server and run:
```bash
cd /home/username/xtradew.online
npm install
```

### STEP 5 — Start the Server

**Using PM2 (recommended for production):**
```bash
npm install -g pm2
pm2 start server.js --name xtrade
pm2 startup
pm2 save
```

**Using Node directly (testing only):**
```bash
node server.js
```

### STEP 6 — Configure Domain / Reverse Proxy

In cPanel → **Setup Node.js App** (if available):
- Node.js version: 18+
- Application root: `/home/username/xtradew.online`
- Application URL: `xtradew.online`
- Application startup file: `server.js`

**OR** if using Apache, create `.htaccess` in public_html:
```apache
RewriteEngine On
RewriteRule ^(.*)$ http://localhost:3000/$1 [P,L]
```

**OR** if using Nginx, add to your config:
```nginx
server {
    listen 80;
    server_name xtradew.online www.xtradew.online;
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 🔐 DEFAULT ADMIN LOGIN
| Field    | Value                     |
|----------|---------------------------|
| URL      | https://xtradew.online/admin |
| Email    | admin@xtradew.online      |
| Password | Admin@123456              |

> ⚠️ **Change the admin password immediately after first login!**

---

## ✅ ADMIN FEATURES
| Feature | Description |
|---------|-------------|
| 👥 Users | View all users, search, suspend, ban |
| 💰 Balance | Credit or debit any user's balance manually |
| ⚡ Trades | View all trades, **set WIN or LOSS** for any trade |
| ⬆️ Withdrawals | **Approve / Reject / Change wallet address** |
| 🪪 KYC | Review documents, approve or reject |
| 🪙 Markets | Add, edit, pause, delete trading pairs |
| 📊 Dashboard | Live stats, pending alerts, activity feed |

## 🏦 USER FEATURES
| Feature | Description |
|---------|-------------|
| Register/Login | JWT-based authentication |
| Dashboard | Balance, P&L, trade stats |
| Markets | Live market prices |
| Trade | Place BUY/SELL trades |
| My Trades | View trade history with outcomes |
| Withdraw | Request withdrawals (KYC required) |
| KYC | Upload identity documents |
| Profile | Update info & change password |

---

## ⚙️ API ENDPOINTS

### Auth
- `POST /api/auth/register`
- `POST /api/auth/login`

### User (requires login)
- `GET  /api/user/profile`
- `GET  /api/user/dashboard`
- `PUT  /api/user/profile`
- `PUT  /api/user/password`

### Markets
- `GET  /api/markets`

### Trades (requires login)
- `POST /api/trades`
- `GET  /api/trades`

### Withdrawals (requires login + KYC)
- `POST /api/withdrawals`
- `GET  /api/withdrawals`

### KYC (requires login)
- `POST /api/kyc/submit` (multipart/form-data)
- `GET  /api/kyc/status`

### Admin (requires admin login)
- `GET  /api/admin/stats`
- `GET  /api/admin/users`
- `POST /api/admin/users/:id/balance`  ← Add/Remove balance
- `GET  /api/admin/trades`
- `PUT  /api/admin/trades/:id/outcome` ← Set WIN/LOSS
- `GET  /api/admin/withdrawals`
- `PUT  /api/admin/withdrawals/:id`    ← Approve/Reject/Change wallet
- `GET  /api/admin/kyc`
- `PUT  /api/admin/kyc/:id`
- `GET  /api/admin/markets`
- `POST /api/admin/markets`
- `PUT  /api/admin/markets/:id`
- `DELETE /api/admin/markets/:id`

---

## 🛠️ REQUIREMENTS
- **Node.js** 18+
- **MySQL** 5.7+ or 8.0+
- **Hosting** with Node.js support (VPS, cPanel Node.js App, etc.)

---

## 📞 SUPPORT
Website: xtradew.online
