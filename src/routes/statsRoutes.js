const express = require('express');
const router = express.Router();
const db = require('../database/db');

router.get('/', (req, res) => {
  try {
    const stats = db.getAnalyticsStats();
    const projects = db.getAllProjects();
    const tickets = db.getAllTickets();

    // Group tickets by category
    const categoryCount = {};
    for (const t of tickets) {
      categoryCount[t.category] = (categoryCount[t.category] || 0) + 1;
    }

    // Project progress breakdown
    const projectProgress = projects.map(p => ({
      name: p.name,
      progress: p.progress,
      status: p.status,
      category: p.category
    }));

    res.json({
      ...stats,
      ticketCategories: categoryCount,
      projectProgress
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

