require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const path       = require('path');
const rateLimit  = require('express-rate-limit');

const app = express();

// ── MIDDLEWARE ──────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL || '*', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limiting
app.use('/api/auth', rateLimit({ windowMs: 15*60*1000, max: 20, message: { success:false, message:'Too many requests, try again later' } }));
app.use('/api/', rateLimit({ windowMs: 1*60*1000, max: 100 }));

// ── ROUTES ──────────────────────────────────────────────
app.use('/api/auth',        require('./routes/auth'));
app.use('/api/user',        require('./routes/user'));
app.use('/api/markets',     require('./routes/markets'));
app.use('/api/trades',      require('./routes/trades'));
app.use('/api/withdrawals', require('./routes/withdrawals'));
app.use('/api/kyc',         require('./routes/kyc'));
app.use('/api/admin',       require('./routes/admin'));

// ── SERVE FRONTEND ──────────────────────────────────────
app.get('/admin*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('*',       (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ── ERROR HANDLER ───────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success:false, message: err.message || 'Internal server error' });
});

// ── START ───────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Xtrade server running on port ${PORT}`);
  console.log(`🌐 Visit: http://localhost:${PORT}`);
  console.log(`🔐 Admin: http://localhost:${PORT}/admin`);
});
