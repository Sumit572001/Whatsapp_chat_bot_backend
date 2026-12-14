const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { WhatsAppService } = require('../services/whatsappService');

/**
 * GET /api/conversations
 * Returns recent conversation summaries grouped by user
 */
router.get('/', (req, res) => {
  try {
    const list = db.getRecentConversationsList();
    res.json(list);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/conversations/:phone
 * Returns full message thread for a user
 */
router.get('/:phone', (req, res) => {
  try {
    const { phone } = req.params;
    const user = db.getUserByPhone(phone);
    const messages = db.getConversationHistory(phone, 100);
    res.json({ user, messages });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/conversations/:phone/reply
 * Manual message sent by human support agent from dashboard
 */
router.post('/:phone/reply', async (req, res) => {
  try {
    const { phone } = req.params;
    const { message } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    const user = db.getUserByPhone(phone);
    const result = await WhatsAppService.sendTextMessage(phone, message, {
      userName: user ? user.name : 'Customer',
      sender: 'agent'
    });

    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/conversations/:phone/takeover
 * Toggle Human Agent Takeover
 */
router.post('/:phone/takeover', (req, res) => {
  try {
    const { phone } = req.params;
    const { takeover } = req.body;

    db.setHumanTakeover(phone, takeover);
    const user = db.getUserByPhone(phone);

    res.json({ success: true, user });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

