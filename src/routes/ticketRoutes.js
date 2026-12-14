const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { WhatsAppService } = require('../services/whatsappService');

router.get('/', (req, res) => {
  try {
    const tickets = db.getAllTickets();
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes, notifyCustomer = false } = req.body;

    const updated = db.updateTicketStatus(id, status, notes);

    if (notifyCustomer && updated.phone) {
      const notificationMsg = `📢 *Update on Your Query #${updated.ticket_number}*\n\n` +
        `Current Status: *${updated.status}*\n` +
        (notes ? `Resolution Notes: ${notes}\n\n` : '\n') +
        `If you need further assistance, reply here or call our helpline.`;

      await WhatsAppService.sendTextMessage(updated.phone, notificationMsg, {
        userName: updated.customer_name,
        sender: 'bot'
      });
    }

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

