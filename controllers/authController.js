const jwt = require('jsonwebtoken');
const User = require('../models/User');
const appEvents = require('../events/appEvents');

const ALLOWED_ROLES = new Set(['user', 'admin']);

function signToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      username: user.username,
      role: user.role,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
  );
}

/**
 * Register a new user with bcrypt-hashed password.
 */
async function signup(req, res) {
  try {
    const { username, email, password, role } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Username, email, and password are required' });
    }

    const existingUser = await User.findOne({
      $or: [{ email: email.toLowerCase() }, { username: username.trim() }],
    });
    if (existingUser) {
      return res.status(409).json({ message: 'Username or email already exists' });
    }

    const assignedRole = role && ALLOWED_ROLES.has(role) ? role : 'user';

    const user = await User.create({
      username,
      email,
      password,
      role: assignedRole,
    });

    appEvents.emit('user:registered', {
      id: user._id.toString(),
      username: user.username,
      email: user.email,
    });

    return res.status(201).json({
      message: 'User registered',
      id: user._id,
      username: user.username,
      email: user.email,
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: 'Server error during registration' });
  }
}

/**
 * Authenticate user credentials and issue a signed JWT cookie and body token.
 */
async function login(req, res) {
  try {
    const { email, username, password } = req.body;
    const identifier = email ? { email: email.toLowerCase() } : username ? { username: username.trim() } : null;

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Email or username and password are required' });
    }

    const user = await User.findOne(identifier);
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = signToken(user);

    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 24 * 60 * 60 * 1000,
    });

    appEvents.emit('user:loggedIn', {
      id: user._id.toString(),
      username: user.username,
      role: user.role,
    });

    return res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: 'Server error during login' });
  }
}

/**
 * Clear the authentication cookie.
 */
function logout(req, res) {
  res.clearCookie('token');
  return res.status(200).json({ message: 'Logged out successfully' });
}

/**
 * Return the authenticated user's profile (excluding password).
 */
async function getProfile(req, res) {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    return res.status(200).json(user);
  } catch (error) {
    return res.status(500).json({ message: 'Server error fetching profile' });
  }
}

/**
 * Admin-only endpoint to list all registered users (demonstrates RBAC).
 */
async function listUsers(req, res) {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    return res.status(200).json(users);
  } catch (error) {
    return res.status(500).json({ message: 'Server error fetching users' });
  }
}

module.exports = {
  signup,
  login,
  logout,
  getProfile,
  listUsers,
};
