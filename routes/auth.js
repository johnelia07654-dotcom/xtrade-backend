const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const db      = require('../config/db');

const sign = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone, country, referral_code } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ success:false, message:'Name, email and password are required' });
    if (password.length < 8)
      return res.status(400).json({ success:false, message:'Password must be at least 8 characters' });

    const [existing] = await db.query('SELECT id FROM users WHERE email=?', [email]);
    if (existing.length)
      return res.status(409).json({ success:false, message:'Email already registered' });

    const hashed = await bcrypt.hash(password, 12);
    const [result] = await db.query(
      'INSERT INTO users (name,email,password,phone,country,referral_code) VALUES (?,?,?,?,?,?)',
      [name.trim(), email.toLowerCase().trim(), hashed, phone||null, country||null, referral_code||null]
    );

    const token = sign(result.insertId);
    const [user] = await db.query(
      'SELECT id,name,email,role,status,balance,kyc_status FROM users WHERE id=?',
      [result.insertId]
    );
    res.status(201).json({ success:true, message:'Account created successfully', token, user: user[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ success:false, message:'Email and password required' });

    const [rows] = await db.query('SELECT * FROM users WHERE email=?', [email.toLowerCase().trim()]);
    if (!rows.length)
      return res.status(401).json({ success:false, message:'Invalid email or password' });

    const user = rows[0];
    if (user.status !== 'active')
      return res.status(403).json({ success:false, message:'Your account has been suspended. Contact support.' });

    const match = await bcrypt.compare(password, user.password);
    if (!match)
      return res.status(401).json({ success:false, message:'Invalid email or password' });

    const token = sign(user.id);
    const { password:_, ...safeUser } = user;
    res.json({ success:true, message:'Login successful', token, user: safeUser });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success:false, message:'Server error' });
  }
});

module.exports = router;
