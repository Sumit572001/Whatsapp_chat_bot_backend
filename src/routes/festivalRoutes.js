const express = require('express');
const router = express.Router();
const db = require('../database/db');
const FestivalScheduler = require('../services/festivalScheduler');

/**
 * GET /api/festivals
 * List festivals with optional ?year=&month= filter and audience statistics
 */
router.get('/', (req, res) => {
  try {
    const { year, month } = req.query;
    const y = year ? parseInt(year, 10) : null;
    const m = month ? parseInt(month, 10) : null;

    const festivals = db.getAllFestivals(y, m);
    const allCustomers = db.getAllCustomerPhones();

    const scheduledCount = festivals.filter(f => f.status === 'Scheduled').length;
    const sentCount = festivals.filter(f => f.status === 'Sent').length;

    res.json({
      festivals,
      stats: {
        totalFestivals: festivals.length,
        scheduledCount,
        sentCount,
        audienceCount: allCustomers.length
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/festivals/:id
 * Get single festival by ID
 */
router.get('/:id', (req, res) => {
  try {
    const festival = db.getFestivalById(req.params.id);
    if (!festival) {
      return res.status(404).json({ error: 'Festival not found' });
    }
    res.json(festival);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/festivals
 * Create a new festival / celebration date
 */
router.post('/', (req, res) => {
  try {
    const { name, date, category, image_url, greeting_message, scheduled_time, is_active } = req.body;

    if (!name || !date || !greeting_message) {
      return res.status(400).json({ error: 'Name, date, and greeting_message are required' });
    }

    const created = db.createFestival({
      name,
      date,
      category,
      image_url,
      greeting_message,
      scheduled_time,
      is_active
    });

    res.status(201).json(created);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/festivals/:id
 * Update festival details (image, message, date, active status)
 */
router.put('/:id', (req, res) => {
  try {
    const updated = db.updateFestival(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'Festival not found' });
    }
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/festivals/:id
 * Delete festival
 */
router.delete('/:id', (req, res) => {
  try {
    const deleted = db.deleteFestival(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Festival not found' });
    }
    res.json({ success: true, message: 'Festival deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/festivals/:id/generate-ai-wish
 * Uses Google Gemini AI to generate a strictly 1 to 2 line official festival wish
 */
router.post('/:id/generate-ai-wish', async (req, res) => {
  try {
    const festival = db.getFestivalById(req.params.id);
    if (!festival) {
      return res.status(404).json({ error: 'Festival not found' });
    }

    const generatedWish = await FestivalScheduler.generateAIWish(festival.name, festival.date);
    res.json({ wish: generatedWish });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/festivals/generate-ai-wish
 * Generate 1 to 2 line wish for arbitrary festival name & date
 */
router.post('/generate-ai-wish', async (req, res) => {
  try {
    const { festivalName, festivalDate } = req.body;
    if (!festivalName) {
      return res.status(400).json({ error: 'festivalName is required' });
    }

    const generatedWish = await FestivalScheduler.generateAIWish(festivalName, festivalDate || '');
    res.json({ wish: generatedWish });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/festivals/:id/send-now
 * Manually trigger instant broadcast or test send to simulator / phone
 */
router.post('/:id/send-now', async (req, res) => {
  try {
    const { testPhone } = req.body;
    const result = await FestivalScheduler.triggerManualBroadcast(req.params.id, testPhone);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
