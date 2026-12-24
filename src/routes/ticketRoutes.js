const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { WhatsAppService } = require('../services/whatsappService');
const templateStore = require('../services/templateStore');

const QUERY_TEMPLATE_KEY = 'query_templates';
const DEFAULT_QUERY_TEMPLATES = [
  {
    id: 'qry_tpl_ack',
    title: 'Query Acknowledged - Under Review',
    tag: 'Standard',
    message:
      'Namaste {name}, humne aapki query (#{ticket}) receive kar li hai. Hamari support aur engineering team ispar kaam kar rahi hai aur 24-48 business hours mein update degi. — Nyati Group',
    createdAt: new Date().toISOString()
  },
  {
    id: 'qry_tpl_inspection',
    title: 'Site Engineer Inspection Scheduled',
    tag: 'Site Inspection',
    message:
      'Hello {name}, aapki query (#{ticket}) ke liye site engineer inspection schedule kar diya gaya hai. Hamari team jald hi aapse contact karegi. — Nyati Group',
    createdAt: new Date().toISOString()
  },
  {
    id: 'qry_tpl_vip',
    title: 'Priority Grievance Escalation',
    tag: 'Important Client',
    message:
      'Hello {name}, aapki complaint (#{ticket}) ko high priority par escalate kar diya gaya hai. Hamare senior manager aaj hi aapse connect karenge. — Nyati Group',
    createdAt: new Date().toISOString()
  },
  {
    id: 'qry_tpl_resolved',
    title: 'Issue Resolved Confirmation',
    tag: 'Resolved',
    message:
      'Namaste {name}, aapki query (#{ticket}) successfully resolve ho gayi hai. Agar aapko koi aur madad chahiye toh kripya reply karein. — Nyati Group',
    createdAt: new Date().toISOString()
  }
];

router.get('/', (req, res) => {
  try {
    const tickets = db.getAllTickets();
    res.json(tickets);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/templates', (req, res) => {
  try {
    const templates = templateStore.getTemplatesList(QUERY_TEMPLATE_KEY, DEFAULT_QUERY_TEMPLATES);
    res.json({ success: true, templates });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/templates', (req, res) => {
  try {
    const result = templateStore.createTemplate(QUERY_TEMPLATE_KEY, DEFAULT_QUERY_TEMPLATES, 'qry_tpl', req.body || {});
    if (result.error) return res.status(400).json({ success: false, error: result.error });
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/templates/:templateId', (req, res) => {
  try {
    const result = templateStore.updateTemplate(
      QUERY_TEMPLATE_KEY,
      DEFAULT_QUERY_TEMPLATES,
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
    const result = templateStore.deleteTemplate(QUERY_TEMPLATE_KEY, DEFAULT_QUERY_TEMPLATES, req.params.templateId);
    res.json({ success: true, ...result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/send-template', async (req, res) => {
  try {
    const result = await templateStore.sendTemplateToTicket(req.params.id, {
      templateTitle: 'Query Response',
      ...(req.body || {})
    });
    if (result.error) return res.status(result.status).json({ success: false, error: result.error });
    res.json(result.data);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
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

router.delete('/:id', (req, res) => {
  try {
    const deleted = db.deleteTicket(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Ticket not found' });
    return res.json({ success: true, deleted });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

module.exports = router;
