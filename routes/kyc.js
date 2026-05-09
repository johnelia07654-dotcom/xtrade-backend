const router = require('express').Router();
const multer = require('multer');
const path   = require('path');
const fs     = require('fs');
const db     = require('../config/db');
const { auth } = require('../middleware/auth');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../public/uploads/kyc');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `kyc_${req.user.id}_${file.fieldname}_${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg','.jpeg','.png','.pdf'];
    if (allowed.includes(path.extname(file.originalname).toLowerCase())) cb(null, true);
    else cb(new Error('Only jpg, jpeg, png, pdf allowed'));
  }
});

// POST /api/kyc/submit
router.post('/submit', auth, upload.fields([
  { name:'document_front', maxCount:1 },
  { name:'document_back',  maxCount:1 },
  { name:'selfie',         maxCount:1 }
]), async (req, res) => {
  try {
    const { document_type } = req.body;
    if (!document_type)
      return res.status(400).json({ success:false, message:'Document type required' });

    const files = req.files || {};
    const front  = files.document_front ? `/uploads/kyc/${files.document_front[0].filename}` : null;
    const back   = files.document_back  ? `/uploads/kyc/${files.document_back[0].filename}`  : null;
    const selfie = files.selfie         ? `/uploads/kyc/${files.selfie[0].filename}`         : null;

    // Upsert KYC
    const [existing] = await db.query('SELECT id FROM kyc_submissions WHERE user_id=?', [req.user.id]);
    if (existing.length) {
      await db.query(
        'UPDATE kyc_submissions SET document_type=?,document_front=?,document_back=?,selfie=?,status="pending",admin_note=NULL,submitted_at=NOW() WHERE user_id=?',
        [document_type, front, back, selfie, req.user.id]
      );
    } else {
      await db.query(
        'INSERT INTO kyc_submissions (user_id,document_type,document_front,document_back,selfie) VALUES (?,?,?,?,?)',
        [req.user.id, document_type, front, back, selfie]
      );
    }
    await db.query('UPDATE users SET kyc_status="pending" WHERE id=?', [req.user.id]);
    res.json({ success:true, message:'KYC submitted successfully. Under review.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success:false, message: err.message || 'Server error' });
  }
});

// GET /api/kyc/status
router.get('/status', auth, async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM kyc_submissions WHERE user_id=?', [req.user.id]);
    res.json({ success:true, kyc: rows[0]||null, kyc_status: req.user.kyc_status });
  } catch (err) {
    res.status(500).json({ success:false, message:'Server error' });
  }
});

module.exports = router;
