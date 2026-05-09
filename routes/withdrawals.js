const router = require('express').Router();
const db     = require('../config/db');
const { auth } = require('../middleware/auth');

// POST /api/withdrawals
router.post('/', auth, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { asset, amount, wallet_address, network } = req.body;
    if (!asset || !amount || !wallet_address)
      return res.status(400).json({ success:false, message:'asset, amount and wallet_address required' });

    const amt = parseFloat(amount);
    if (amt <= 0) return res.status(400).json({ success:false, message:'Amount must be greater than 0' });

    const [userRows] = await conn.query('SELECT balance,kyc_status FROM users WHERE id=? FOR UPDATE', [req.user.id]);
    const user = userRows[0];

    if (user.kyc_status !== 'verified')
      return res.status(403).json({ success:false, message:'KYC verification required before withdrawal' });
    if (parseFloat(user.balance) < amt)
      return res.status(400).json({ success:false, message:'Insufficient balance' });

    // Check for pending withdrawal
    const [pending] = await conn.query(
      'SELECT id FROM withdrawals WHERE user_id=? AND status="pending"', [req.user.id]
    );
    if (pending.length)
      return res.status(400).json({ success:false, message:'You already have a pending withdrawal request' });

    await conn.beginTransaction();
    await conn.query('UPDATE users SET balance=balance-? WHERE id=?', [amt, req.user.id]);

    const [result] = await conn.query(
      'INSERT INTO withdrawals (user_id,asset,amount,wallet_address,network) VALUES (?,?,?,?,?)',
      [req.user.id, asset, amt, wallet_address, network||'TRC-20']
    );

    const newBal = parseFloat(user.balance) - amt;
    await conn.query(
      'INSERT INTO transactions (user_id,type,description,amount,balance_after,ref_id) VALUES (?,?,?,?,?,?)',
      [req.user.id,'withdrawal',`Withdrawal request: ${amt} ${asset}`, amt, newBal, result.insertId]
    );

    await conn.commit();
    conn.release();
    res.status(201).json({ success:true, message:'Withdrawal request submitted. Awaiting admin approval.' });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error(err);
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// GET /api/withdrawals
router.get('/', auth, async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT * FROM withdrawals WHERE user_id=? ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ success:true, withdrawals: rows });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

module.exports = router;
