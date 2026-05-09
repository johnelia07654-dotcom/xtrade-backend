const jwt = require('jsonwebtoken');
const db  = require('../config/db');

const auth = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer '))
      return res.status(401).json({ success:false, message:'No token provided' });

    const token   = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const [rows] = await db.query(
      'SELECT id,name,email,role,status,balance,kyc_status,phone,country FROM users WHERE id=?',
      [decoded.id]
    );
    if (!rows.length)
      return res.status(401).json({ success:false, message:'User not found' });
    if (rows[0].status !== 'active')
      return res.status(403).json({ success:false, message:'Account suspended or banned' });

    req.user = rows[0];
    next();
  } catch {
    return res.status(401).json({ success:false, message:'Invalid or expired token' });
  }
};

const adminOnly = (req, res, next) => {
  if (req.user.role !== 'admin')
    return res.status(403).json({ success:false, message:'Admin access required' });
  next();
};

module.exports = { auth, adminOnly };
