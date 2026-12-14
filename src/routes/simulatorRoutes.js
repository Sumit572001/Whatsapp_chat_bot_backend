const express = require('express');
const router = express.Router();
const BotFlowService = require('../services/botFlowService');
const db = require('../database/db');

/**
 * POST /api/simulator/send
 * Simulates a message sent by a customer on WhatsApp
 */
router.post('/send', async (req, res) => {
  try {
    const { phone = '919876543210', text, interactiveId, userName = 'Sumit Verma' } = req.body;

    if (!text && !interactiveId) {
      return res.status(400).json({ error: 'Text or interactiveId is required' });
    }

    const result = await BotFlowService.handleIncomingMessage({
      from: phone,
      text: text || '',
      interactiveId: interactiveId || null,
      userName: userName || 'Sumit Verma',
      rawPayload: { simulated: true, timestamp: Date.now() }
    });

    const messages = db.getConversationHistory(phone, 20);

    return res.json({
      success: true,
      result,
      messages
    });
  } catch (error) {
    console.error('[Simulator Error]:', error);
    return res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/simulator/reset
 * Resets test phone history
 */
router.post('/reset', (req, res) => {
  try {
    const { phone = '919876543210' } = req.body;
    db.db.prepare('DELETE FROM conversations WHERE phone = ?').run(phone);
    return res.json({ success: true, message: `History cleared for ${phone}` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

module.exports = router;

