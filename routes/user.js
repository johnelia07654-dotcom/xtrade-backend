const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db     = require('../config/db');
const { auth } = require('../middleware/auth');

// GET /api/user/profile
router.get('/profile', auth, async (req, res) => {
  res.json({ success:true, user: req.user });
});

// PUT /api/user/profile
router.put('/profile', auth, async (req, res) => {
  try {
    const { name, phone, country } = req.body;
    await db.query('UPDATE users SET name=?,phone=?,country=? WHERE id=?',
      [name||req.user.name, phone||null, country||null, req.user.id]);
    res.json({ success:true, message:'Profile updated' });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// PUT /api/user/password
router.put('/password', auth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password)
      return res.status(400).json({ success:false, message:'All fields required' });
    if (new_password.length < 8)
      return res.status(400).json({ success:false, message:'Password must be at least 8 characters' });

    const [rows] = await db.query('SELECT password FROM users WHERE id=?', [req.user.id]);
    const match  = await bcrypt.compare(current_password, rows[0].password);
    if (!match) return res.status(400).json({ success:false, message:'Current password is incorrect' });

    const hashed = await bcrypt.hash(new_password, 12);
    await db.query('UPDATE users SET password=? WHERE id=?', [hashed, req.user.id]);
    res.json({ success:true, message:'Password changed successfully' });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// GET /api/user/dashboard  (balance + stats summary)
router.get('/dashboard', auth, async (req, res) => {
  try {
    const uid = req.user.id;
    const [trades]  = await db.query(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN outcome='win' THEN 1 ELSE 0 END) as wins,
              SUM(CASE WHEN outcome='loss' THEN 1 ELSE 0 END) as losses,
              SUM(CASE WHEN status='closed' THEN profit_loss ELSE 0 END) as total_pnl
       FROM trades WHERE user_id=?`, [uid]);

    const [wds] = await db.query(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) as pending
       FROM withdrawals WHERE user_id=?`, [uid]);

    const [txs] = await db.query(
      `SELECT * FROM transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 10`, [uid]);

    res.json({
      success: true,
      balance: req.user.balance,
      trades:  trades[0],
      withdrawals: wds[0],
      recent_transactions: txs
    });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

module.exports = router;
