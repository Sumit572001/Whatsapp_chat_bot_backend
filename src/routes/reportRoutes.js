const express = require('express');
const router = express.Router();
const db = require('../database/db');

/**
 * GET /api/reports/tickets/csv
 */
router.get('/tickets/csv', (req, res) => {
  try {
    const csvData = db.getTicketsCsv();
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="PMIS_Tickets_Export_${Date.now()}.csv"`);
    res.status(200).send(csvData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/reports/conversations/csv
 */
router.get('/conversations/csv', (req, res) => {
  try {
    const csvData = db.getConversationsCsv();
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="WhatsApp_Chat_Logs_${Date.now()}.csv"`);
    res.status(200).send(csvData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

