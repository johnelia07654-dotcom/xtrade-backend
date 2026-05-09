const router = require('express').Router();
const db     = require('../config/db');
const { auth } = require('../middleware/auth');

// GET /api/markets  — public
router.get('/', async (req, res) => {
  try {
    const [markets] = await db.query(
      'SELECT id,name,symbol,icon,color,price,change_24h,volume_24h,min_trade,max_trade,fee_percent,status FROM markets ORDER BY id'
    );
    res.json({ success:true, markets });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

// GET /api/markets/:id
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM markets WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success:false, message:'Market not found' });
    res.json({ success:true, market: rows[0] });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

module.exports = router;
