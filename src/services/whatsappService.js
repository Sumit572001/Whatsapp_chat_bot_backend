const axios = require('axios');
const config = require('../config/config');
const db = require('../database/db');

// In-memory set of connected WebSocket clients for live real-time UI
const wsClients = new Set();

function registerWebSocketClient(ws) {
  wsClients.add(ws);
  ws.on('close', () => wsClients.delete(ws));
}

function broadcastEvent(type, payload) {
  const data = JSON.stringify({ type, payload, timestamp: new Date().toISOString() });
  for (const client of wsClients) {
    try {
      if (client.readyState === 1) { // OPEN
        client.send(data);
      }
    } catch (err) {
      console.error('[WS] Broadcast error:', err.message);
    }
  }
}

class WhatsAppService {
  /**
   * Send plain text message
   */
  static async sendTextMessage(to, text, metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');
    
    // Save to database
    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: text,
      sender: metadata.sender || 'bot',
      msgType: 'text',
      rawPayload: metadata.rawPayload || null
    });

    // Notify connected admin dashboard / simulator clients in real-time
    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg
    });

    // If Meta WhatsApp credentials are configured, send via Meta Graph API
    if (config.whatsapp.phoneNumberId && config.whatsapp.accessToken) {
      try {
        const url = `${config.whatsapp.graphApiUrl}/${config.whatsapp.phoneNumberId}/messages`;
        const payload = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanTo,
          type: 'text',
          text: { preview_url: false, body: text }
        };

        const res = await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${config.whatsapp.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        console.log(`[WhatsApp API] Message delivered to ${cleanTo}:`, res.data);
        return { success: true, metaResponse: res.data, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error delivering message to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      console.log(`[WhatsApp Simulated Mode] Message to ${cleanTo}: "${text.substring(0, 80)}..."`);
      return { success: true, simulated: true, savedMsg };
    }
  }

  /**
   * Send image with caption (e.g. Festival Greeting Image + 1-2 line greeting)
   */
  static async sendImageMessage(to, imageUrl, caption = '', metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');

    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: `🖼️ [Festival Greeting Image]\n${caption}`,
      sender: metadata.sender || 'bot',
      msgType: 'image',
      rawPayload: { imageUrl, caption }
    });

    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg,
      image: {
        imageUrl,
        caption
      }
    });

    if (config.whatsapp.phoneNumberId && config.whatsapp.accessToken) {
      try {
        const url = `${config.whatsapp.graphApiUrl}/${config.whatsapp.phoneNumberId}/messages`;
        const payload = {
          messaging_product: 'whatsapp',
          to: cleanTo,
          type: 'image',
          image: {
            link: imageUrl,
            caption: caption
          }
        };

        const res = await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${config.whatsapp.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        console.log(`[WhatsApp API] Image delivered to ${cleanTo}:`, res.data);
        return { success: true, metaResponse: res.data, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error sending image to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      console.log(`[WhatsApp Simulated Mode] Image to ${cleanTo}: ${imageUrl} with caption: "${caption.substring(0, 80)}..."`);
      return { success: true, simulated: true, savedMsg };
    }
  }

  /**
   * Send interactive reply buttons (up to 3 buttons)
   * buttons: Array of { id: string, title: string }
   */
  static async sendInteractiveButtons(to, bodyText, buttons, headerText = null, footerText = null, metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');

    // Formatted text description for history
    const btnLabels = buttons.map(b => `[${b.title}]`).join('  ');
    const combinedHistoryText = `${headerText ? headerText + '\n\n' : ''}${bodyText}\n\nOptions:\n${btnLabels}`;

    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: combinedHistoryText,
      sender: metadata.sender || 'bot',
      msgType: 'interactive_button',
      rawPayload: { 
        buttons, 
        headerText, 
        footerText, 
        mediaUrl: metadata.mediaUrl || null 
      }
    });

    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg,
      interactive: {
        type: 'button',
        headerText,
        bodyText,
        footerText,
        mediaUrl: metadata.mediaUrl || null,
        buttons
      }
    });

    if (config.whatsapp.phoneNumberId && config.whatsapp.accessToken) {
      try {
        const url = `${config.whatsapp.graphApiUrl}/${config.whatsapp.phoneNumberId}/messages`;
        const payload = {
          messaging_product: 'whatsapp',
          to: cleanTo,
          type: 'interactive',
          interactive: {
            type: 'button',
            ...(metadata.mediaUrl 
              ? { header: { type: 'image', image: { link: metadata.mediaUrl } } }
              : (headerText ? { header: { type: 'text', text: headerText } } : {})
            ),
            body: { text: bodyText },
            ...(footerText ? { footer: { text: footerText } } : {}),
            action: {
              buttons: buttons.slice(0, 3).map(btn => ({
                type: 'reply',
                reply: {
                  id: btn.id,
                  title: btn.title.substring(0, 20)
                }
              }))
            }
          }
        };

        const res = await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${config.whatsapp.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        return { success: true, metaResponse: res.data, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error sending buttons to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      console.log(`[WhatsApp Simulated Mode] Buttons to ${cleanTo}: ${btnLabels}`);
      return { success: true, simulated: true, savedMsg };
    }
  }

  /**
   * Send interactive list menu (e.g. Main Menu or Project List)
   * sections: Array of { title: string, rows: Array<{ id, title, description }> }
   */
  static async sendInteractiveList(to, bodyText, buttonText, sections, headerText = null, footerText = null, metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');

    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: `${headerText ? headerText + '\n\n' : ''}${bodyText}\n\n[List Menu: ${buttonText}]`,
      sender: metadata.sender || 'bot',
      msgType: 'interactive_list',
      rawPayload: { sections, buttonText, headerText, footerText }
    });

    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg,
      interactive: {
        type: 'list',
        headerText,
        bodyText,
        buttonText,
        sections,
        footerText
      }
    });

    if (config.whatsapp.phoneNumberId && config.whatsapp.accessToken) {
      try {
        const url = `${config.whatsapp.graphApiUrl}/${config.whatsapp.phoneNumberId}/messages`;
        const payload = {
          messaging_product: 'whatsapp',
          to: cleanTo,
          type: 'interactive',
          interactive: {
            type: 'list',
            ...(headerText ? { header: { type: 'text', text: headerText } } : {}),
            body: { text: bodyText },
            ...(footerText ? { footer: { text: footerText } } : {}),
            action: {
              button: buttonText.substring(0, 20),
              sections: sections.map(sec => ({
                title: sec.title.substring(0, 24),
                rows: sec.rows.slice(0, 10).map(row => ({
                  id: row.id,
                  title: row.title.substring(0, 24),
                  ...(row.description ? { description: row.description.substring(0, 72) } : {})
                }))
              }))
            }
          }
        };

        const res = await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${config.whatsapp.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        return { success: true, metaResponse: res.data, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error sending list menu to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      console.log(`[WhatsApp Simulated Mode] List Menu to ${cleanTo}: ${buttonText}`);
      return { success: true, simulated: true, savedMsg };
    }
  }

  /**
   * Send document / brochure link
   */
  static async sendDocument(to, documentUrl, filename, caption = '', metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');

    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: `📄 Document: ${filename}\n${caption}\nLink: ${documentUrl}`,
      sender: metadata.sender || 'bot',
      msgType: 'document',
      rawPayload: { documentUrl, filename, caption }
    });

    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg
    });

    if (config.whatsapp.phoneNumberId && config.whatsapp.accessToken) {
      try {
        const url = `${config.whatsapp.graphApiUrl}/${config.whatsapp.phoneNumberId}/messages`;
        const payload = {
          messaging_product: 'whatsapp',
          to: cleanTo,
          type: 'document',
          document: {
            link: documentUrl,
            caption: caption,
            filename: filename
          }
        };

        const res = await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${config.whatsapp.accessToken}`,
            'Content-Type': 'application/json'
          }
        });
        return { success: true, metaResponse: res.data, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error sending document to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      return { success: true, simulated: true, savedMsg };
    }
  }
}

module.exports = {
  WhatsAppService,
  registerWebSocketClient,
  broadcastEvent
};

