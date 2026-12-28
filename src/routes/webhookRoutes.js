const express = require('express');
const router = express.Router();
const config = require('../config/config');
const BotFlowService = require('../services/botFlowService');
const db = require('../database/db');

/**
 * GET /webhook
 * Verification endpoint required by Meta WhatsApp Cloud API
 */
router.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const expectedToken = db.getSetting('whatsapp_verify_token') || config.whatsapp.verifyToken;

  if (mode && token) {
    if (mode === 'subscribe' && token === expectedToken) {
      console.log('[Webhook Verified] Meta webhook subscription successful!');
      return res.status(200).send(challenge);
    } else {
      console.warn(`[Webhook Verification Failed] Expected: ${expectedToken}, Received: ${token}`);
      return res.sendStatus(403);
    }
  }

  return res.status(400).send('Invalid verification request');
});

/**
 * POST /webhook
 * Receives incoming messages and event notifications from Meta WhatsApp Cloud API
 */
router.post('/', async (req, res) => {
  try {
    const body = req.body;

    // Acknowledge Meta immediately to avoid duplicate webhooks
    res.status(200).send('EVENT_RECEIVED');

    if (body.object !== 'whatsapp_business_account') {
      return;
    }

    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0]?.value;

    if (!changes || !changes.messages || changes.messages.length === 0) {
      // Could be message status update (sent, delivered, read, failed)
      if (changes?.statuses) {
        const statusObj = changes.statuses[0];
        console.log('[Webhook Status Update]:', statusObj?.status);
        if (statusObj?.status === 'failed' || statusObj?.errors) {
          console.error('[Webhook Status Error]:', JSON.stringify(statusObj?.errors || statusObj, null, 2));
        }
      }
      return;
    }

    const message = changes.messages[0];
    const contact = changes.contacts?.[0];
    const fromPhone = message.from;
    const userName = contact?.profile?.name || 'Customer';

    let textContent = '';
    let interactiveId = null;

    if (message.type === 'text') {
      textContent = message.text?.body || '';
    } else if (message.type === 'interactive') {
      const interactive = message.interactive;
      if (interactive.type === 'button_reply') {
        interactiveId = interactive.button_reply?.id;
        textContent = interactive.button_reply?.title;
      } else if (interactive.type === 'list_reply') {
        interactiveId = interactive.list_reply?.id;
        textContent = interactive.list_reply?.title;
      }
    } else if (message.type === 'button') {
      textContent = message.button?.text;
      interactiveId = message.button?.payload;
    } else {
      textContent = `[Received ${message.type} message]`;
    }

    console.log(`[Webhook Message] From: ${fromPhone} (${userName}) - Content: "${textContent}" (Action: ${interactiveId || 'None'})`);

    // Process message through BotFlow
    await BotFlowService.handleIncomingMessage({
      from: fromPhone,
      text: textContent,
      interactiveId,
      userName,
      rawPayload: message
    });
  } catch (error) {
    console.error('[Webhook Error] Error processing incoming webhook:', error);
  }
});

module.exports = router;

