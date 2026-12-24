const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { WhatsAppService, broadcastEvent } = require('../services/whatsappService');

// GET all site visits and site-wise sales contacts
router.get('/', (req, res) => {
  try {
    const visits = db.getAllSiteVisits();
    const contacts = db.getAllSalesContacts();
    res.json({ success: true, visits, contacts });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET sales contacts only
router.get('/contacts', (req, res) => {
  try {
    res.json({ success: true, contacts: db.getAllSalesContacts() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST add a new sales person contact (Site selection is MANDATORY)
router.post('/contacts', (req, res) => {
  try {
    const { name, phone, site_name, role } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanPhone = String(phone || '').replace(/[^0-9]/g, '');
    const cleanSite = String(site_name || '').trim();

    if (!cleanName) {
      return res.status(400).json({ success: false, error: 'Sales person name is required.' });
    }
    if (!cleanPhone || cleanPhone.length < 10) {
      return res.status(400).json({ success: false, error: 'Valid WhatsApp phone number is required.' });
    }
    if (!cleanSite) {
      return res.status(400).json({ success: false, error: 'Selecting the Site / Project is mandatory.' });
    }

    const contact = db.createSalesContact({
      name: cleanName,
      phone: cleanPhone,
      site_name: cleanSite,
      role: role || 'Site Sales Executive'
    });
    res.json({ success: true, contact, contacts: db.getAllSalesContacts() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE remove a sales contact
router.delete('/contacts/:contactId', (req, res) => {
  try {
    const deleted = db.deleteSalesContact(req.params.contactId);
    if (!deleted) return res.status(404).json({ success: false, error: 'Contact not found.' });
    res.json({ success: true, contacts: db.getAllSalesContacts() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH update visit site_name / visit_date / status manually from dashboard
router.patch('/:id', (req, res) => {
  try {
    const { site_name, visit_date, status } = req.body || {};
    const existing = db.getSiteVisitById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Site visit not found.' });

    const updates = {};
    if (site_name !== undefined && String(site_name).trim()) updates.site_name = String(site_name).trim();
    if (visit_date !== undefined && String(visit_date).trim()) updates.visit_date = String(visit_date).trim();
    if (status !== undefined && String(status).trim()) updates.status = String(status).trim();

    const updated = db.updateSiteVisit(existing.id, updates);
    res.json({ success: true, visit: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST marketing user manually selects a sales person and sends Customer OTP + Visit Details on WhatsApp
router.post('/:id/send-sales', async (req, res) => {
  try {
    const visit = db.getSiteVisitById(req.params.id);
    if (!visit) return res.status(404).json({ success: false, error: 'Site visit not found.' });

    const { salesContactId, siteName, visitDate } = req.body || {};
    const contact = db.getAllSalesContacts().find((c) => c.id === salesContactId);
    if (!contact) {
      return res.status(400).json({ success: false, error: 'Please select a valid sales contact.' });
    }

    const finalSiteName = String(siteName || visit.site_name || contact.site_name || 'Nyati Site').trim();
    const finalVisitDate = String(visitDate || visit.visit_date || 'Date Pending').trim();

    const salesMessage =
      `🏗️ *New Site Visit Assigned!*\n\n` +
      `🎫 *Visit Ref:* #${visit.visit_ref}\n` +
      `🔐 *Customer OTP:* *${visit.otp}*\n` +
      `👤 *Customer Name:* ${visit.customer_name}\n` +
      `📞 *Customer Phone:* ${visit.customer_phone}\n` +
      `🏢 *Site / Project:* ${finalSiteName}\n` +
      `📅 *Visit Date:* ${finalVisitDate}\n\n` +
      `Please verify this OTP (*${visit.otp}*) with the customer when they arrive at *${finalSiteName}*.`;

    const delivery = await WhatsAppService.sendTextMessage(contact.phone, salesMessage, {
      userName: contact.name,
      sender: 'agent',
      rawPayload: {
        type: 'site_visit_sales_otp',
        visitId: visit.id,
        visitRef: visit.visit_ref,
        otp: visit.otp,
        customerPhone: visit.customer_phone
      }
    });

    const updated = db.updateSiteVisit(visit.id, {
      site_name: finalSiteName,
      visit_date: finalVisitDate,
      status: visit.status === 'Verified' ? 'Verified' : 'Sent to Sales',
      assigned_sales_id: contact.id,
      assigned_sales_name: contact.name,
      assigned_sales_phone: contact.phone,
      sent_to_sales_at: new Date().toISOString()
    });

    broadcastEvent('site_visit_updated', { visit: updated });

    res.json({
      success: delivery?.success !== false,
      visit: updated,
      delivery
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST verify OTP when customer arrives at site
router.post('/:id/verify-otp', (req, res) => {
  try {
    const visit = db.getSiteVisitById(req.params.id);
    if (!visit) return res.status(404).json({ success: false, error: 'Site visit not found.' });

    const { otp } = req.body || {};
    if (String(otp || '').trim() !== String(visit.otp).trim()) {
      return res.status(400).json({ success: false, error: 'Invalid OTP. Please check the 6-digit OTP code.' });
    }

    const updated = db.updateSiteVisit(visit.id, {
      status: 'Verified',
      verified_at: new Date().toISOString()
    });
    broadcastEvent('site_visit_updated', { visit: updated });
    res.json({ success: true, visit: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE site visit record
router.delete('/:id', (req, res) => {
  try {
    const deleted = db.deleteSiteVisit(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, error: 'Site visit not found.' });
    res.json({ success: true, deleted });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
