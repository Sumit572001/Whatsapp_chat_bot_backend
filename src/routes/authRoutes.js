const express = require('express');
const router = express.Router();
const db = require('../database/db');

/**
 * POST /api/auth/login
 * Authenticates admin credentials against MongoDB (`admin` / `CEO`)
 */
router.post('/login', async (req, res) => {
  try {
    const { userId, password } = req.body;
    if (!userId || !password) {
      return res.status(400).json({ error: 'Please enter both User ID and Password.' });
    }

    const user = await db.verifyAdminCredentials(userId, password);
    if (!user) {
      return res.status(401).json({ error: 'Invalid User ID or Password. Please try again.' });
    }

    const session = await db.createAdminSession(user);
    console.log(`[Auth] Admin "${user.userId}" logged in successfully.`);

    res.json({
      success: true,
      token: session.token,
      user
    });
  } catch (error) {
    console.error('[Auth Login Error]:', error);
    res.status(500).json({ error: 'Authentication failed: ' + error.message });
  }
});

/**
 * GET /api/auth/verify
 * Verifies bearer session token stored in MongoDB
 */
router.get('/verify', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await db.verifyAdminToken(token);
    if (!user) {
      return res.status(401).json({ authenticated: false, error: 'Session expired or invalid.' });
    }
    res.json({ authenticated: true, user });
  } catch (error) {
    res.status(500).json({ authenticated: false, error: error.message });
  }
});

/**
 * POST /api/auth/logout
 * Invalidates admin session in MongoDB
 */
router.post('/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    await db.deleteAdminSession(token);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
