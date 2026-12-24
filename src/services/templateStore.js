const db = require('../database/db');
const { WhatsAppService } = require('../services/whatsappService');

/**
 * Shared MongoDB-backed template CRUD & single-ticket WhatsApp template sender
 * used by both Call Back and Queries & Complaints modules.
 */
function getTemplatesList(settingKey, defaults = []) {
  const raw = db.getSetting(settingKey);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch (e) {
      console.warn(`[Templates] Failed to parse ${settingKey}:`, e.message);
    }
  }
  db.setSetting(settingKey, JSON.stringify(defaults));
  return defaults;
}

function saveTemplatesList(settingKey, list) {
  db.setSetting(settingKey, JSON.stringify(list));
  return list;
}

function createTemplate(settingKey, defaults, idPrefix, { title, tag = 'Standard', message }) {
  const cleanTitle = String(title || '').trim();
  const cleanMsg = String(message || '').trim();
  if (!cleanTitle || !cleanMsg) {
    return { error: 'Template title and message are required.' };
  }
  const list = getTemplatesList(settingKey, defaults);
  const newTpl = {
    id: `${idPrefix}_${Date.now().toString(36)}`,
    title: cleanTitle,
    tag: String(tag || 'Standard').trim() || 'Standard',
    message: cleanMsg,
    createdAt: new Date().toISOString()
  };
  const updated = [newTpl, ...list];
  saveTemplatesList(settingKey, updated);
  return { template: newTpl, templates: updated };
}

function updateTemplate(settingKey, defaults, templateId, { title, tag, message }) {
  const cleanTitle = String(title || '').trim();
  const cleanMsg = String(message || '').trim();
  if (!cleanTitle || !cleanMsg) {
    return { error: 'Template title and message are required.' };
  }
  const list = getTemplatesList(settingKey, defaults);
  const idx = list.findIndex((t) => t.id === templateId);
  if (idx === -1) {
    return { notFound: true, error: 'Template not found.' };
  }
  list[idx] = {
    ...list[idx],
    title: cleanTitle,
    tag: String(tag || list[idx].tag || 'Standard').trim(),
    message: cleanMsg,
    updatedAt: new Date().toISOString()
  };
  saveTemplatesList(settingKey, list);
  return { template: list[idx], templates: list };
}

function deleteTemplate(settingKey, defaults, templateId) {
  const list = getTemplatesList(settingKey, defaults);
  const next = list.filter((t) => t.id !== templateId);
  saveTemplatesList(settingKey, next);
  return { templates: next };
}

async function sendTemplateToTicket(ticketId, { templateId = '', templateTitle = 'Follow-up Message', message, markStatus }) {
  if (!String(message || '').trim()) {
    return { status: 400, error: 'Message content is required.' };
  }

  const ticket = db.getAllTickets().find((t) => t.id === ticketId);
  if (!ticket) {
    return { status: 404, error: 'Record not found.' };
  }

  const customerDisplay =
    ticket.customer_name && ticket.customer_name !== 'Customer'
      ? ticket.customer_name
      : "Sir/Ma'am";

  const renderedMessage = String(message)
    .replace(/\{name\}/gi, customerDisplay)
    .replace(/\{ticket\}/gi, ticket.ticket_number || '')
    .trim();

  const sendResult = await WhatsAppService.sendTextMessage(ticket.phone, renderedMessage, {
    userName: ticket.customer_name || 'Customer',
    sender: 'agent',
    rawPayload: {
      ticketId: ticket.id,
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

  return {
    status: 200,
    data: {
      success: sendResult?.success !== false,
      ticket: updatedTicket,
      renderedMessage,
      delivery: sendResult
    }
  };
}

module.exports = {
  getTemplatesList,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  sendTemplateToTicket
};
