const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { WhatsAppService, broadcastEvent } = require('../services/whatsappService');

/**
 * POST /api/broadcast
 * Broadcasts a WhatsApp message or announcement to registered clients
 */
router.post('/', async (req, res) => {
  try {
    const { title, message, targetGroup = 'all', projectId = null } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    const allUsers = db.getAllUsers();
    let targetUsers = allUsers;

    let projectName = null;
    if (projectId) {
      const proj = db.getProjectByIdOrCode(projectId);
      projectName = proj ? proj.name : null;
    }

    console.log(`[Broadcast] Sending campaign "${title}" to ${targetUsers.length} recipients...`);

    let successCount = 0;
    let failedCount = 0;

    for (const user of targetUsers) {
      try {
        await WhatsAppService.sendTextMessage(user.phone, message, {
          userName: user.name || 'Customer',
          sender: 'agent'
        });
        successCount++;
      } catch (err) {
        console.error(`[Broadcast Error] Failed for ${user.phone}:`, err.message);
        failedCount++;
      }
    }

    // Record campaign in database
    const campaign = db.createCampaign({
      title: title || 'WhatsApp Broadcast Announcement',
      message,
      targetGroup,
      projectName,
      recipientCount: successCount
    });

    broadcastEvent('broadcast_sent', {
      campaign,
      successCount,
      failedCount
    });

    res.json({
      success: true,
      campaign,
      totalTargeted: targetUsers.length,
      successCount,
      failedCount
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/broadcast/history
 */
router.get('/history', (req, res) => {
  try {
    const campaigns = db.getAllCampaigns();
    res.json(campaigns);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

