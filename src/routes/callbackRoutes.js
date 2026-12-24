const express = require('express');
const router = express.Router();
const db = require('../database/db');
const templateStore = require('../services/templateStore');

const SETTING_KEY = 'callback_templates';
const DEFAULT_CALLBACK_TEMPLATES = [
  {
    id: 'cb_tpl_eod',
    title: 'End of Day Follow-up',
    tag: 'After Hours',
    message:
      'Namaste {name}, humne aapka callback request dekha. Aaj ke office hours khatam ho gaye hain, kal subah 10:00 AM hamari team aapko priority par call karegi! — Nyati Group',
    createdAt: new Date().toISOString()
  },
  {
    id: 'cb_tpl_vip',
    title: 'VIP / Important Customer Callback',
    tag: 'Important Client',
    message:
      'Hello {name}, aapka callback request hamari VIP priority list mein hai. Hamare senior relationship manager aapko subah sabse pehle call karenge. Urgent inquiry ke liye aap yahan reply kar sakte hain. — Nyati Group',
    createdAt: new Date().toISOString()
  },
  {
    id: 'cb_tpl_missed',
    title: 'Tried Calling - Unreachable',
    tag: 'Missed Call',
    message:
      'Namaste {name}, hamne aapke callback request par call kiya tha lekin connect nahi ho paya. Kripya apna convenient time reply karein taaki hum aapse baat kar sakein. — Nyati Group',
    createdAt: new Date().toISOString()
  },
  {
    id: 'cb_tpl_nextday',
    title: 'Next Working Day Assurance',
    tag: 'Standard',
    message:
      'Hello {name}, thank you for requesting a callback with Nyati Group! Hamari sales team agle working day par aapse jaldi connect karegi.',
    createdAt: new Date().toISOString()
  }
];

router.get('/', (req, res) => {
  try {
    const callbacks = db.getAllTickets().filter((t) => t.category === 'Callback Request');
    res.json({ success: true, callbacks });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/templates', (req, res) => {
  try {
    const templates = templateStore.getTemplatesList(SETTING_KEY, DEFAULT_CALLBACK_TEMPLATES);
    res.json({ success: true, templates });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/templates', (req, res) => {
  try {
    const result = templateStore.createTemplate(SETTING_KEY, DEFAULT_CALLBACK_TEMPLATES, 'cb_tpl', req.body || {});
    if (result.error) return res.status(400).json({ success: false, error: result.error });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/templates/:templateId', (req, res) => {
  try {
    const result = templateStore.updateTemplate(
      SETTING_KEY,
      DEFAULT_CALLBACK_TEMPLATES,
      req.params.templateId,
      req.body || {}
    );
    if (result.notFound) return res.status(404).json({ success: false, error: result.error });
    if (result.error) return res.status(400).json({ success: false, error: result.error });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/templates/:templateId', (req, res) => {
  try {
    const result = templateStore.deleteTemplate(SETTING_KEY, DEFAULT_CALLBACK_TEMPLATES, req.params.templateId);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/send-template', async (req, res) => {
  try {
    const result = await templateStore.sendTemplateToTicket(req.params.id, {
      templateTitle: 'Callback Follow-up',
      ...(req.body || {})
    });
    if (result.error) return res.status(result.status).json({ success: false, error: result.error });
    res.json(result.data);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
