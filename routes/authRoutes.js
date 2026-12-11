const express = require('express');
const {
  signup,
  login,
  logout,
  getProfile,
  listUsers,
} = require('../controllers/authController');
const { verifyToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/signup', signup);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', verifyToken, getProfile);
router.get('/users', verifyToken, authorizeRoles('admin'), listUsers);

module.exports = router;
