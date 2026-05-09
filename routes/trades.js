const router = require('express').Router();
const db     = require('../config/db');
const { auth } = require('../middleware/auth');

// POST /api/trades  — place a trade
router.post('/', auth, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { market_id, side, amount, duration_mins } = req.body;
    if (!market_id || !side || !amount)
      return res.status(400).json({ success:false, message:'market_id, side, amount required' });
    if (!['buy','sell'].includes(side))
      return res.status(400).json({ success:false, message:'Side must be buy or sell' });

    const [markets] = await conn.query('SELECT * FROM markets WHERE id=? AND status="active"', [market_id]);
    if (!markets.length)
      return res.status(404).json({ success:false, message:'Market not found or paused' });

    const market = markets[0];
    const amt    = parseFloat(amount);

    if (amt < market.min_trade)
      return res.status(400).json({ success:false, message:`Minimum trade amount is $${market.min_trade}` });
    if (amt > market.max_trade)
      return res.status(400).json({ success:false, message:`Maximum trade amount is $${market.max_trade}` });

    const [userRows] = await conn.query('SELECT balance FROM users WHERE id=? FOR UPDATE', [req.user.id]);
    const balance = parseFloat(userRows[0].balance);
    if (balance < amt)
      return res.status(400).json({ success:false, message:'Insufficient balance' });

    await conn.beginTransaction();

    // Deduct balance
    await conn.query('UPDATE users SET balance=balance-? WHERE id=?', [amt, req.user.id]);

    // Create trade
    const [result] = await conn.query(
      'INSERT INTO trades (user_id,market_id,pair,side,amount,entry_price,duration_mins) VALUES (?,?,?,?,?,?,?)',
      [req.user.id, market_id, `${market.symbol}/USDT`, side, amt, market.price, duration_mins||0]
    );

    // Log transaction
    const newBal = balance - amt;
    await conn.query(
      'INSERT INTO transactions (user_id,type,description,amount,balance_after,ref_id) VALUES (?,?,?,?,?,?)',
      [req.user.id,'trade_open',`Trade opened: ${side.toUpperCase()} ${market.symbol}/USDT`,amt, newBal, result.insertId]
    );

    await conn.commit();
    conn.release();

    const [trade] = await db.query('SELECT * FROM trades WHERE id=?', [result.insertId]);
    res.status(201).json({ success:true, message:'Trade placed successfully', trade: trade[0] });
  } catch (err) {
    await conn.rollback();
    conn.release();
    console.error(err);
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// GET /api/trades  — user's own trades
router.get('/', auth, async (req, res) => {
  try {
    const { status, page=1, limit=20 } = req.query;
    const offset = (page-1)*limit;
    let sql    = 'SELECT t.*,m.name as market_name FROM trades t JOIN markets m ON t.market_id=m.id WHERE t.user_id=?';
    const params = [req.user.id];
    if (status) { sql += ' AND t.status=?'; params.push(status); }
    sql += ' ORDER BY t.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    const [trades] = await db.query(sql, params);
    const [count]  = await db.query('SELECT COUNT(*) as total FROM trades WHERE user_id=?', [req.user.id]);
    res.json({ success:true, trades, total: count[0].total });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// GET /api/trades/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT t.*,m.name as market_name,m.symbol FROM trades t JOIN markets m ON t.market_id=m.id WHERE t.id=? AND t.user_id=?',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ success:false, message:'Trade not found' });
    res.json({ success:true, trade: rows[0] });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

module.exports = router;
