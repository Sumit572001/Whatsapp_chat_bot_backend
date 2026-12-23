const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { WhatsAppService } = require('../services/whatsappService');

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

function getTemplatesList() {
  const raw = db.getSetting('callback_templates');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn('[Callbacks] Failed to parse callback_templates:', e.message);
    }
  }
  db.setSetting('callback_templates', JSON.stringify(DEFAULT_CALLBACK_TEMPLATES));
  return DEFAULT_CALLBACK_TEMPLATES;
}

function saveTemplatesList(list) {
  db.setSetting('callback_templates', JSON.stringify(list));
  return list;
}

// GET all callback requests
router.get('/', (req, res) => {
  try {
    const callbacks = db.getAllTickets().filter((t) => t.category === 'Callback Request');
    res.json({ success: true, callbacks });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET all saved callback reply templates
router.get('/templates', (req, res) => {
  try {
    const templates = getTemplatesList();
    res.json({ success: true, templates });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create a new callback template
router.post('/templates', (req, res) => {
  try {
    const { title, tag = 'Standard', message } = req.body || {};
    if (!String(title || '').trim() || !String(message || '').trim()) {
      return res.status(400).json({ success: false, error: 'Template title and message are required.' });
    }
    const list = getTemplatesList();
    const newTpl = {
      id: `cb_tpl_${Date.now().toString(36)}`,
      title: String(title).trim(),
      tag: String(tag || 'Standard').trim() || 'Standard',
      message: String(message).trim(),
      createdAt: new Date().toISOString()
    };
    const updated = [newTpl, ...list];
    saveTemplatesList(updated);
    res.json({ success: true, template: newTpl, templates: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update a callback template
router.put('/templates/:templateId', (req, res) => {
  try {
    const { templateId } = req.params;
    const { title, tag, message } = req.body || {};
    if (!String(title || '').trim() || !String(message || '').trim()) {
      return res.status(400).json({ success: false, error: 'Template title and message are required.' });
    }
    const list = getTemplatesList();
    const idx = list.findIndex((t) => t.id === templateId);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Template not found.' });
    }
    list[idx] = {
      ...list[idx],
      title: String(title).trim(),
      tag: String(tag || list[idx].tag || 'Standard').trim(),
      message: String(message).trim(),
      updatedAt: new Date().toISOString()
    };
    saveTemplatesList(list);
    res.json({ success: true, template: list[idx], templates: list });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE remove a callback template
router.delete('/templates/:templateId', (req, res) => {
  try {
    const { templateId } = req.params;
    const list = getTemplatesList();
    const next = list.filter((t) => t.id !== templateId);
    saveTemplatesList(next);
    res.json({ success: true, templates: next });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST send a chosen template to a single callback customer on WhatsApp
router.post('/:id/send-template', async (req, res) => {
  try {
    const { id } = req.params;
    const { templateId = '', templateTitle = 'Callback Follow-up', message, markStatus } = req.body || {};
    if (!String(message || '').trim()) {
      return res.status(400).json({ success: false, error: 'Message content is required.' });
    }

    const ticket = db.getAllTickets().find((t) => t.id === id);
    if (!ticket) {
      return res.status(404).json({ success: false, error: 'Callback request not found.' });
    }

    const customerDisplay =
      ticket.customer_name && ticket.customer_name !== 'Customer'
        ? ticket.customer_name
        : 'Sir/Ma\'am';
    const renderedMessage = String(message).replace(/\{name\}/gi, customerDisplay).trim();

    const sendResult = await WhatsAppService.sendTextMessage(ticket.phone, renderedMessage, {
      userName: ticket.customer_name || 'Customer',
      sender: 'agent',
      rawPayload: {
        callbackTicketId: ticket.id,
        templateId,
        templateTitle
      }
    });

    const timestampIst = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const auditEntry = `[${timestampIst}] Sent template "${templateTitle}": ${renderedMessage}`;
    const combinedNotes = ticket.resolution_notes
      ? `${ticket.resolution_notes}\n${auditEntry}`
      : auditEntry;
    const nextStatus = markStatus || (ticket.status === 'Open' ? 'In Progress' : ticket.status);

    const updatedTicket = db.updateTicketStatus(ticket.id, nextStatus, combinedNotes);

    res.json({
      success: sendResult?.success !== false,
      ticket: updatedTicket,
      renderedMessage,
      delivery: sendResult
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
