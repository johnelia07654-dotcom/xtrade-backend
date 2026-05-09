const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db     = require('../config/db');
const { auth, adminOnly } = require('../middleware/auth');

router.use(auth, adminOnly);

// ── DASHBOARD STATS ──────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const [[users]]   = await db.query('SELECT COUNT(*) as total, SUM(balance) as total_balance FROM users WHERE role="user"');
    const [[trades]]  = await db.query('SELECT COUNT(*) as total, SUM(CASE WHEN status="open" THEN 1 ELSE 0 END) as open_count FROM trades');
    const [[wds]]     = await db.query('SELECT COUNT(*) as pending FROM withdrawals WHERE status="pending"');
    const [[kyc]]     = await db.query('SELECT COUNT(*) as pending FROM kyc_submissions WHERE status="pending"');
    const [[revenue]] = await db.query('SELECT SUM(amount*fee_percent/100) as fees FROM trades t JOIN markets m ON t.market_id=m.id WHERE t.status="closed"');

    res.json({
      success: true,
      stats: {
        total_users:   users.total,
        total_balance: users.total_balance || 0,
        total_trades:  trades.total,
        open_trades:   trades.open_count,
        pending_withdrawals: wds.pending,
        pending_kyc:   kyc.pending,
        total_fees:    revenue.fees || 0
      }
    });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

// ── RECENT ACTIVITY ──────────────────────────────────────
router.get('/activity', async (req, res) => {
  try {
    const [txs] = await db.query(
      `SELECT t.*,u.name,u.email FROM transactions t JOIN users u ON t.user_id=u.id ORDER BY t.created_at DESC LIMIT 20`
    );
    res.json({ success:true, activity: txs });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

// ── USERS ────────────────────────────────────────────────
router.get('/users', async (req, res) => {
  try {
    const { search, status, page=1, limit=20 } = req.query;
    const offset = (page-1)*parseInt(limit);
    let sql = 'SELECT id,name,email,role,status,balance,kyc_status,phone,country,created_at FROM users WHERE role="user"';
    const params = [];
    if (search) { sql += ' AND (name LIKE ? OR email LIKE ?)'; params.push(`%${search}%`,`%${search}%`); }
    if (status) { sql += ' AND status=?'; params.push(status); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);
    const [users] = await db.query(sql, params);
    const [[{total}]] = await db.query('SELECT COUNT(*) as total FROM users WHERE role="user"');
    res.json({ success:true, users, total });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

router.get('/users/:id', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id,name,email,role,status,balance,kyc_status,phone,country,created_at FROM users WHERE id=?',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success:false, message:'User not found' });
    const [trades] = await db.query('SELECT * FROM trades WHERE user_id=? ORDER BY created_at DESC LIMIT 10', [req.params.id]);
    const [wds]    = await db.query('SELECT * FROM withdrawals WHERE user_id=? ORDER BY created_at DESC LIMIT 10', [req.params.id]);
    res.json({ success:true, user: rows[0], trades, withdrawals: wds });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

router.put('/users/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active','suspended','banned'].includes(status))
      return res.status(400).json({ success:false, message:'Invalid status' });
    await db.query('UPDATE users SET status=? WHERE id=?', [status, req.params.id]);
    res.json({ success:true, message:`User ${status}` });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

// ── BALANCE ADJUSTMENT ───────────────────────────────────
router.post('/users/:id/balance', async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { amount, type, note } = req.body; // type: credit | debit
    if (!amount || !type) return res.status(400).json({ success:false, message:'amount and type required' });
    if (!['credit','debit'].includes(type)) return res.status(400).json({ success:false, message:'type must be credit or debit' });

    const amt = parseFloat(amount);
    if (amt <= 0) return res.status(400).json({ success:false, message:'Amount must be positive' });

    await conn.beginTransaction();
    const [userRows] = await conn.query('SELECT balance FROM users WHERE id=? FOR UPDATE', [req.params.id]);
    if (!userRows.length) { await conn.rollback(); conn.release(); return res.status(404).json({ success:false, message:'User not found' }); }

    const before = parseFloat(userRows[0].balance);
    const after  = type === 'credit' ? before + amt : before - amt;
    if (after < 0) { await conn.rollback(); conn.release(); return res.status(400).json({ success:false, message:'Balance cannot go negative' }); }

    await conn.query('UPDATE users SET balance=? WHERE id=?', [after, req.params.id]);
    await conn.query(
      'INSERT INTO balance_adjustments (user_id,admin_id,amount,type,note,balance_before,balance_after) VALUES (?,?,?,?,?,?,?)',
      [req.params.id, req.user.id, amt, type, note||null, before, after]
    );
    await conn.query(
      'INSERT INTO transactions (user_id,type,description,amount,balance_after) VALUES (?,?,?,?,?)',
      [req.params.id,'balance_adjustment',`Admin ${type}: ${note||'Manual adjustment'}`, type==='credit'?amt:-amt, after]
    );

    await conn.commit();
    conn.release();
    res.json({ success:true, message:`Balance ${type}ed successfully`, balance_before: before, balance_after: after });
  } catch (err) {
    await conn.rollback(); conn.release();
    console.error(err); res.status(500).json({ success:false, message:'Server error' });
  }
});

// ── TRADES MANAGEMENT ────────────────────────────────────
router.get('/trades', async (req, res) => {
  try {
    const { status, page=1, limit=20 } = req.query;
    const offset = (page-1)*parseInt(limit);
    let sql = `SELECT t.*,u.name as user_name,u.email as user_email,m.name as market_name
               FROM trades t JOIN users u ON t.user_id=u.id JOIN markets m ON t.market_id=m.id`;
    const params = [];
    if (status) { sql += ' WHERE t.status=?'; params.push(status); }
    sql += ' ORDER BY t.created_at DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), offset);
    const [trades] = await db.query(sql, params);
    const [[{total}]] = await db.query('SELECT COUNT(*) as total FROM trades');
    res.json({ success:true, trades, total });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

// ADMIN CONTROL: Set trade outcome (win / loss)
router.put('/trades/:id/outcome', async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { outcome, profit_loss } = req.body; // outcome: win | loss | cancelled
    if (!['win','loss','cancelled'].includes(outcome))
      return res.status(400).json({ success:false, message:'outcome must be win, loss or cancelled' });

    await conn.beginTransaction();

    const [tradeRows] = await conn.query(
      'SELECT t.*,m.price as market_price FROM trades t JOIN markets m ON t.market_id=m.id WHERE t.id=?',
      [req.params.id]
    );
    if (!tradeRows.length) { await conn.rollback(); conn.release(); return res.status(404).json({ success:false, message:'Trade not found' }); }
    const trade = tradeRows[0];
    if (trade.status === 'closed') { await conn.rollback(); conn.release(); return res.status(400).json({ success:false, message:'Trade already closed' }); }

    let pnl        = parseFloat(profit_loss) || 0;
    let returnAmt  = parseFloat(trade.amount);
    let closePrice = trade.market_price;

    if (outcome === 'win') {
      if (pnl <= 0) pnl = parseFloat(trade.amount) * 0.80; // default 80% profit
      returnAmt = parseFloat(trade.amount) + pnl;
    } else if (outcome === 'loss') {
      pnl       = -parseFloat(trade.amount);
      returnAmt = 0; // user loses entire amount
    } else {
      // cancelled — refund full amount
      pnl       = 0;
      returnAmt = parseFloat(trade.amount);
    }

    // Update trade
    await conn.query(
      'UPDATE trades SET outcome=?,status="closed",profit_loss=?,close_price=?,closed_at=NOW() WHERE id=?',
      [outcome, pnl, closePrice, req.params.id]
    );

    // Credit back to user
    if (returnAmt > 0) {
      await conn.query('UPDATE users SET balance=balance+? WHERE id=?', [returnAmt, trade.user_id]);
    }

    const [userRows] = await conn.query('SELECT balance FROM users WHERE id=?', [trade.user_id]);
    const newBal = parseFloat(userRows[0].balance);
    await conn.query(
      'INSERT INTO transactions (user_id,type,description,amount,balance_after,ref_id) VALUES (?,?,?,?,?,?)',
      [trade.user_id,'trade_close',`Trade closed: ${outcome.toUpperCase()} ${trade.pair}`, returnAmt, newBal, trade.id]
    );

    await conn.commit();
    conn.release();
    res.json({ success:true, message:`Trade marked as ${outcome}`, pnl, return_amount: returnAmt });
  } catch (err) {
    await conn.rollback(); conn.release();
    console.error(err); res.status(500).json({ success:false, message:'Server error' });
  }
});

// ── WITHDRAWALS ──────────────────────────────────────────
router.get('/withdrawals', async (req, res) => {
  try {
    const { status } = req.query;
    let sql = `SELECT w.*,u.name as user_name,u.email as user_email FROM withdrawals w JOIN users u ON w.user_id=u.id`;
    const params = [];
    if (status) { sql += ' WHERE w.status=?'; params.push(status); }
    sql += ' ORDER BY w.created_at DESC';
    const [rows] = await db.query(sql, params);
    res.json({ success:true, withdrawals: rows });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

router.put('/withdrawals/:id', async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { action, admin_note, new_wallet } = req.body; // action: approve | reject | change_wallet
    if (!['approve','reject','change_wallet'].includes(action))
      return res.status(400).json({ success:false, message:'action must be approve, reject or change_wallet' });

    await conn.beginTransaction();

    const [wdRows] = await conn.query('SELECT * FROM withdrawals WHERE id=?', [req.params.id]);
    if (!wdRows.length) { await conn.rollback(); conn.release(); return res.status(404).json({ success:false, message:'Withdrawal not found' }); }
    const wd = wdRows[0];

    if (action === 'change_wallet') {
      if (!new_wallet) { await conn.rollback(); conn.release(); return res.status(400).json({ success:false, message:'new_wallet required' }); }
      await conn.query('UPDATE withdrawals SET admin_changed_wallet=?,admin_note=? WHERE id=?', [new_wallet, admin_note||null, req.params.id]);
      await conn.commit(); conn.release();
      return res.json({ success:true, message:'Wallet address updated' });
    }

    if (wd.status !== 'pending') { await conn.rollback(); conn.release(); return res.status(400).json({ success:false, message:'Withdrawal already processed' }); }

    if (action === 'approve') {
      await conn.query('UPDATE withdrawals SET status="approved",admin_note=?,processed_at=NOW() WHERE id=?', [admin_note||null, req.params.id]);
    } else {
      // Reject: refund balance
      await conn.query('UPDATE withdrawals SET status="rejected",admin_note=?,processed_at=NOW() WHERE id=?', [admin_note||null, req.params.id]);
      await conn.query('UPDATE users SET balance=balance+? WHERE id=?', [wd.amount, wd.user_id]);
      const [userRows] = await conn.query('SELECT balance FROM users WHERE id=?', [wd.user_id]);
      await conn.query(
        'INSERT INTO transactions (user_id,type,description,amount,balance_after,ref_id) VALUES (?,?,?,?,?,?)',
        [wd.user_id,'balance_adjustment',`Withdrawal rejected & refunded: ${wd.amount} ${wd.asset}`, wd.amount, userRows[0].balance, wd.id]
      );
    }

    await conn.commit(); conn.release();
    res.json({ success:true, message:`Withdrawal ${action}d` });
  } catch (err) {
    await conn.rollback(); conn.release();
    console.error(err); res.status(500).json({ success:false, message:'Server error' });
  }
});

// ── KYC ─────────────────────────────────────────────────
router.get('/kyc', async (req, res) => {
  try {
    const { status } = req.query;
    let sql = `SELECT k.*,u.name,u.email FROM kyc_submissions k JOIN users u ON k.user_id=u.id`;
    const params = [];
    if (status) { sql += ' WHERE k.status=?'; params.push(status); }
    sql += ' ORDER BY k.submitted_at DESC';
    const [rows] = await db.query(sql, params);
    res.json({ success:true, submissions: rows });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

router.put('/kyc/:id', async (req, res) => {
  try {
    const { action, admin_note } = req.body; // action: approve | reject
    if (!['approve','reject'].includes(action))
      return res.status(400).json({ success:false, message:'action must be approve or reject' });

    const [rows] = await db.query('SELECT * FROM kyc_submissions WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success:false, message:'KYC not found' });

    const newStatus = action === 'approve' ? 'verified' : 'rejected';
    await db.query('UPDATE kyc_submissions SET status=?,admin_note=?,reviewed_at=NOW() WHERE id=?', [newStatus, admin_note||null, req.params.id]);
    await db.query('UPDATE users SET kyc_status=? WHERE id=?', [newStatus, rows[0].user_id]);
    res.json({ success:true, message:`KYC ${action}d` });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

// ── MARKETS MANAGEMENT ───────────────────────────────────
router.get('/markets', async (req, res) => {
  try {
    const [markets] = await db.query('SELECT * FROM markets ORDER BY id');
    res.json({ success:true, markets });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

router.post('/markets', async (req, res) => {
  try {
    const { name, symbol, icon, color, price, change_24h, volume_24h, min_trade, max_trade, fee_percent } = req.body;
    if (!name || !symbol || !price) return res.status(400).json({ success:false, message:'name, symbol, price required' });
    const [result] = await db.query(
      'INSERT INTO markets (name,symbol,icon,color,price,change_24h,volume_24h,min_trade,max_trade,fee_percent) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [name, symbol.toUpperCase(), icon||'●', color||'#00e5ff', price, change_24h||0, volume_24h||'$0', min_trade||10, max_trade||100000, fee_percent||0.10]
    );
    res.status(201).json({ success:true, message:'Market added', id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ success:false, message:'Symbol already exists' });
    res.status(500).json({ success:false, message:'Server error' });
  }
});

router.put('/markets/:id', async (req, res) => {
  try {
    const { name, price, change_24h, volume_24h, min_trade, max_trade, fee_percent, status } = req.body;
    await db.query(
      'UPDATE markets SET name=COALESCE(?,name),price=COALESCE(?,price),change_24h=COALESCE(?,change_24h),volume_24h=COALESCE(?,volume_24h),min_trade=COALESCE(?,min_trade),max_trade=COALESCE(?,max_trade),fee_percent=COALESCE(?,fee_percent),status=COALESCE(?,status) WHERE id=?',
      [name||null, price||null, change_24h||null, volume_24h||null, min_trade||null, max_trade||null, fee_percent||null, status||null, req.params.id]
    );
    res.json({ success:true, message:'Market updated' });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

router.delete('/markets/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM markets WHERE id=?', [req.params.id]);
    res.json({ success:true, message:'Market deleted' });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

// ── REPORTS ──────────────────────────────────────────────
router.get('/reports/summary', async (req, res) => {
  try {
    const [monthly] = await db.query(`
      SELECT DATE_FORMAT(created_at,'%Y-%m') as month,
             COUNT(*) as trades,
             SUM(CASE WHEN outcome='win' THEN 1 ELSE 0 END) as wins,
             SUM(CASE WHEN outcome='loss' THEN 1 ELSE 0 END) as losses,
             SUM(amount) as volume
      FROM trades WHERE status='closed'
      GROUP BY month ORDER BY month DESC LIMIT 12
    `);
    const [topUsers] = await db.query(`
      SELECT u.name,u.email,COUNT(t.id) as trades,SUM(t.amount) as volume
      FROM trades t JOIN users u ON t.user_id=u.id
      GROUP BY t.user_id ORDER BY volume DESC LIMIT 10
    `);
    res.json({ success:true, monthly, top_users: topUsers });
  } catch (err) { res.status(500).json({ success:false, message:'Server error' }); }
});

module.exports = router;
