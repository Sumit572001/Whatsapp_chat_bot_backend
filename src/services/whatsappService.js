const axios = require('axios');
const fs = require('fs');
const path = require('path');
const config = require('../config/config');
const db = require('../database/db');

// In-memory set of connected WebSocket clients for live real-time UI
const wsClients = new Set();

// Cache uploaded Meta Media IDs keyed by `${phoneNumberId}:${filename}`
const metaMediaCache = new Map();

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
   * Retrieve active Meta WhatsApp credentials (DB settings take priority over .env)
   */
  static getWhatsAppCredentials() {
    const saved = db.getAllSettings ? db.getAllSettings() : {};
    return {
      phoneNumberId: saved.whatsapp_phone_number_id || config.whatsapp.phoneNumberId || '',
      accessToken: saved.whatsapp_access_token || config.whatsapp.accessToken || '',
      publicBaseUrl: String(saved.whatsapp_public_base_url || config.whatsapp.publicBaseUrl || '').trim().replace(/\/+$/, ''),
      graphApiUrl: config.whatsapp.graphApiUrl || 'https://graph.facebook.com/v25.0'
    };
  }

  /**
   * Resolve a relative URL (e.g. /api/bot-flow/media/...) into a full HTTPS URL when publicBaseUrl is configured
   */
  static resolvePublicUrl(rawUrl, creds = this.getWhatsAppCredentials()) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^https:\/\//i.test(creds.publicBaseUrl) && trimmed.startsWith('/')) {
      return `${creds.publicBaseUrl}${trimmed}`;
    }
    return '';
  }

  /**
   * Upload a locally stored bot-flow image directly to Meta Media API to obtain a persistent media ID
   */
  static async uploadLocalFileToMeta(filePath, filename, creds) {
    try {
      if (!creds.phoneNumberId || !creds.accessToken || !fs.existsSync(filePath)) {
        return null;
      }
      const ext = path.extname(filename).toLowerCase();
      const mimeMap = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif'
      };
      const mimeType = mimeMap[ext] || 'image/jpeg';
      const fileBuffer = fs.readFileSync(filePath);
      const formData = new FormData();
      formData.append('messaging_product', 'whatsapp');
      formData.append('type', mimeType);
      formData.append('file', new Blob([fileBuffer], { type: mimeType }), filename);

      const uploadUrl = `${creds.graphApiUrl}/${creds.phoneNumberId}/media`;
      const response = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`
        },
        body: formData
      });
      const data = await response.json();
      if (response.ok && data?.id) {
        return String(data.id);
      }
      console.error('[WhatsApp Media Upload Error]:', data);
      return null;
    } catch (err) {
      console.error('[WhatsApp Media Upload Exception]:', err.message);
      return null;
    }
  }

  /**
   * Resolve image URL for Meta Cloud API: returns { link } for public HTTPS URLs or { id } via Meta Media Upload
   */
  static async resolveMetaImage(mediaUrl, creds = this.getWhatsAppCredentials()) {
    if (!mediaUrl || typeof mediaUrl !== 'string') return null;
    const trimmed = mediaUrl.trim();
    if (!trimmed) return null;

    if (/^https:\/\//i.test(trimmed)) {
      return { link: trimmed };
    }

    const resolvedPublicUrl = this.resolvePublicUrl(trimmed, creds);
    if (/^https:\/\//i.test(resolvedPublicUrl)) {
      return { link: resolvedPublicUrl };
    }

    if (trimmed.startsWith('/api/bot-flow/media/')) {
      const filename = path.basename(trimmed);
      const filePath = path.resolve(__dirname, '../../public/uploads/bot-flow', filename);
      if (creds.phoneNumberId && creds.accessToken && fs.existsSync(filePath)) {
        const cacheKey = `${creds.phoneNumberId}:${filename}`;
        if (metaMediaCache.has(cacheKey)) {
          return { id: metaMediaCache.get(cacheKey) };
        }
        const mediaId = await this.uploadLocalFileToMeta(filePath, filename, creds);
        if (mediaId) {
          metaMediaCache.set(cacheKey, mediaId);
          return { id: mediaId };
        }
      }
    }

    return null;
  }

  /**
   * Shared helper to post a message payload to Meta WhatsApp Cloud API
   */
  static async sendToMetaGraphApi(payload, creds = this.getWhatsAppCredentials()) {
    const url = `${creds.graphApiUrl}/${creds.phoneNumberId}/messages`;
    const res = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json'
      }
    });
    return res.data;
  }

  /**
   * Build valid Meta Cloud API v21.0 Interactive Media Carousel payload (Quick Reply cards)
   */
  static buildMetaCarouselPayload(to, bodyText, cardsWithMedia = []) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: {
        type: 'carousel',
        body: { text: String(bodyText || 'Explore our projects:').substring(0, 1024) },
        action: {
          cards: cardsWithMedia.slice(0, 10).map((card, idx) => ({
            card_index: idx,
            header: {
              type: 'image',
              image: card.metaImage
            },
            body: {
              text: `*${card.title}*${card.description ? `\n${card.description}` : ''}`.substring(0, 160)
            },
            action: {
              buttons: [
                {
                  type: 'quick_reply',
                  quick_reply: {
                    id: String(card.id || `card_${idx}`).substring(0, 256),
                    title: (card.buttonLabel || 'View Project').substring(0, 20)
                  }
                }
              ]
            }
          }))
        }
      }
    };
  }

  /**
   * Build safe Meta Interactive List fallback when carousel constraints (<2 cards / missing images) apply
   */
  static buildMetaListFallbackPayload(to, bodyText, cards = []) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: String(bodyText || 'Explore our projects:').substring(0, 1024) },
        action: {
          button: 'View Projects',
          sections: [
            {
              title: 'Projects Directory',
              rows: cards.slice(0, 10).map((card, idx) => ({
                id: String(card.id || `card_${idx}`).substring(0, 200),
                title: String(card.title || `Project ${idx + 1}`).substring(0, 24),
                description: String(card.description || '').substring(0, 72)
              }))
            }
          ]
        }
      }
    };
  }

  /**
   * Send interactive CTA URL button on Meta Cloud API so links (e.g. 3D Model) open in customer browser
   */
  static async sendCtaUrlMetaMessage(to, bodyText, url, displayText = 'View 3D Model', headerImage = null, creds = this.getWhatsAppCredentials()) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) return null;
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        ...(headerImage ? { header: { type: 'image', image: headerImage } } : {}),
        body: { text: String(bodyText || 'Explore our 3D Model:').substring(0, 1024) },
        action: {
          name: 'cta_url',
          parameters: {
            display_text: String(displayText || 'View 3D Model').trim().substring(0, 20) || 'View 3D Model',
            url: /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`
          }
        }
      }
    };
    return await this.sendToMetaGraphApi(payload, creds);
  }

  /**
   * Send plain text message
   */
  static async sendTextMessage(to, text, metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');
    const model3dUrl = String(metadata.model3dUrl || '').trim();
    const model3dLabel = String(metadata.model3dLabel || 'View 3D Model').trim() || 'View 3D Model';
    const rawPayload = metadata.rawPayload || (model3dUrl ? { model3dUrl, model3dLabel } : null);
    
    // Save to database
    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: text,
      sender: metadata.sender || 'bot',
      msgType: model3dUrl ? 'interactive_cta_url' : 'text',
      rawPayload
    });

    // Notify connected admin dashboard / simulator clients in real-time
    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg
    });

    const creds = this.getWhatsAppCredentials();
    if (creds.phoneNumberId && creds.accessToken) {
      try {
        const metaData = model3dUrl
          ? await this.sendCtaUrlMetaMessage(cleanTo, text, model3dUrl, model3dLabel, null, creds)
          : await this.sendToMetaGraphApi({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: cleanTo,
              type: 'text',
              text: { preview_url: false, body: text }
            }, creds);
        console.log(`[WhatsApp API] Message delivered to ${cleanTo}:`, metaData);
        return { success: true, metaResponse: metaData, savedMsg };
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
   * Send additional images sequentially on live Meta Graph API when a node attaches multiple photos
   */
  static async sendExtraMetaImages(to, extraUrls = [], creds = this.getWhatsAppCredentials()) {
    for (const rawUrl of extraUrls) {
      const resolved = await this.resolveMetaImage(rawUrl, creds);
      if (resolved) {
        await this.sendToMetaGraphApi({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'image',
          image: { ...resolved }
        }, creds);
      }
    }
  }

  /**
   * Send image with caption (e.g. Festival Greeting Image + 1-2 line greeting)
   */
  static async sendImageMessage(to, imageUrl, caption = '', metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');
    const mediaUrls = Array.isArray(metadata.mediaUrls) && metadata.mediaUrls.length > 0
      ? metadata.mediaUrls.filter(Boolean)
      : (imageUrl ? [imageUrl] : []);
    const primaryUrl = mediaUrls[0] || imageUrl;
    const model3dUrl = String(metadata.model3dUrl || '').trim();
    const model3dLabel = String(metadata.model3dLabel || 'View 3D Model').trim() || 'View 3D Model';

    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: `🖼️ [Bot Photo Message]\n${caption}`,
      sender: metadata.sender || 'bot',
      msgType: 'image',
      rawPayload: { imageUrl: primaryUrl, mediaUrl: primaryUrl, mediaUrls, caption, model3dUrl, model3dLabel }
    });

    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg,
      image: {
        imageUrl: primaryUrl,
        mediaUrls,
        caption,
        model3dUrl,
        model3dLabel
      }
    });

    const creds = this.getWhatsAppCredentials();
    if (creds.phoneNumberId && creds.accessToken) {
      try {
        const metaImage = await this.resolveMetaImage(primaryUrl, creds);
        let metaData;
        if (model3dUrl) {
          metaData = await this.sendCtaUrlMetaMessage(cleanTo, caption, model3dUrl, model3dLabel, metaImage, creds);
        } else {
          const payload = metaImage
            ? {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: cleanTo,
                type: 'image',
                image: {
                  ...metaImage,
                  caption: caption
                }
              }
            : {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: cleanTo,
                type: 'text',
                text: { preview_url: false, body: caption }
              };
          metaData = await this.sendToMetaGraphApi(payload, creds);
        }
        if (mediaUrls.length > 1) {
          await this.sendExtraMetaImages(cleanTo, mediaUrls.slice(1), creds);
        }
        console.log(`[WhatsApp API] Image delivered to ${cleanTo}:`, metaData);
        return { success: true, metaResponse: metaData, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error sending image to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      console.log(`[WhatsApp Simulated Mode] Image(s) (${mediaUrls.length}) to ${cleanTo}: ${primaryUrl}`);
      return { success: true, simulated: true, savedMsg };
    }
  }

  /**
   * Send interactive reply buttons (up to 3 buttons)
   * buttons: Array of { id: string, title: string }
   */
  static async sendInteractiveButtons(to, bodyText, buttons, headerText = null, footerText = null, metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');

    // Deduplicate button IDs & titles for history/Simulator (allow unlimited buttons in Simulator)
    const seenIds = new Set();
    const seenTitles = new Set();
    const normalizedButtons = [];
    for (let i = 0; i < (buttons || []).length; i++) {
      const b = buttons[i] || {};
      const id = String(b.id || `btn_${i}`).substring(0, 256);
      const fullTitle = String(b.title || `Option ${i + 1}`).trim();
      const title = fullTitle.substring(0, 20);
      if (!fullTitle || seenIds.has(id) || seenTitles.has(fullTitle.toLowerCase())) continue;
      seenIds.add(id);
      seenTitles.add(fullTitle.toLowerCase());
      normalizedButtons.push({ id, title: fullTitle, metaTitle: title });
    }

    // Formatted text description for history
    const btnLabels = normalizedButtons.map(b => `[${b.title}]`).join('  ');
    const combinedHistoryText = `${headerText ? headerText + '\n\n' : ''}${bodyText}${btnLabels ? `\n\nOptions:\n${btnLabels}` : ''}`;
    const mediaUrls = Array.isArray(metadata.mediaUrls) && metadata.mediaUrls.length > 0
      ? metadata.mediaUrls.filter(Boolean)
      : (metadata.mediaUrl ? [metadata.mediaUrl] : []);
    const primaryMediaUrl = mediaUrls[0] || null;
    const model3dUrl = String(metadata.model3dUrl || '').trim();
    const model3dLabel = String(metadata.model3dLabel || 'View 3D Model').trim() || 'View 3D Model';

    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: combinedHistoryText,
      sender: metadata.sender || 'bot',
      msgType: 'interactive_button',
      rawPayload: { 
        buttons: normalizedButtons.map(b => ({ id: b.id, title: b.title })), 
        headerText, 
        footerText, 
        mediaUrl: primaryMediaUrl,
        mediaUrls,
        model3dUrl,
        model3dLabel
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
        mediaUrl: primaryMediaUrl,
        mediaUrls,
        model3dUrl,
        model3dLabel,
        buttons: normalizedButtons.map(b => ({ id: b.id, title: b.title }))
      }
    });

    const creds = this.getWhatsAppCredentials();
    if (creds.phoneNumberId && creds.accessToken) {
      try {
        const metaImage = primaryMediaUrl ? await this.resolveMetaImage(primaryMediaUrl, creds) : null;
        const headerBlock = metaImage
          ? { header: { type: 'image', image: metaImage } }
          : (headerText ? { header: { type: 'text', text: String(headerText).substring(0, 60) } } : {});

        const safeBodyText = String(bodyText || '').substring(0, 1024);
        let payload;
        if (normalizedButtons.length > 0 && normalizedButtons.length <= 3) {
          payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: cleanTo,
            type: 'interactive',
            interactive: {
              type: 'button',
              ...headerBlock,
              body: { text: safeBodyText },
              ...(footerText ? { footer: { text: String(footerText).substring(0, 60) } } : {}),
              action: {
                buttons: normalizedButtons.map((btn) => ({
                  type: 'reply',
                  reply: {
                    id: btn.id,
                    title: btn.metaTitle
                  }
                }))
              }
            }
          };
        } else if (normalizedButtons.length > 3) {
          if (metaImage) {
            await this.sendToMetaGraphApi({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: cleanTo,
              type: 'image',
              image: { ...metaImage }
            }, creds);
          }
          payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: cleanTo,
            type: 'interactive',
            interactive: {
              type: 'list',
              body: { text: safeBodyText },
              action: {
                button: 'Select Option',
                sections: [
                  {
                    title: 'Available Options',
                    rows: normalizedButtons.slice(0, 10).map(btn => ({
                      id: btn.id,
                      title: btn.title.substring(0, 24)
                    }))
                  }
                ]
              }
            }
          };
        } else {
          payload = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: cleanTo,
            type: 'text',
            text: { preview_url: false, body: combinedHistoryText.substring(0, 4096) }
          };
        }

        const metaData = await this.sendToMetaGraphApi(payload, creds);
        if (mediaUrls.length > 1) {
          await this.sendExtraMetaImages(cleanTo, mediaUrls.slice(1), creds);
        }
        if (model3dUrl) {
          await this.sendCtaUrlMetaMessage(cleanTo, '🧊 Open Interactive 3D Model in Browser:', model3dUrl, model3dLabel, null, creds);
        }
        return { success: true, metaResponse: metaData, savedMsg };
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

    const creds = this.getWhatsAppCredentials();
    if (creds.phoneNumberId && creds.accessToken) {
      try {
        const payload = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanTo,
          type: 'interactive',
          interactive: {
            type: 'list',
            ...(headerText ? { header: { type: 'text', text: String(headerText).substring(0, 60) } } : {}),
            body: { text: bodyText },
            ...(footerText ? { footer: { text: String(footerText).substring(0, 60) } } : {}),
            action: {
              button: String(buttonText || 'View Options').substring(0, 20),
              sections: sections.map(sec => ({
                title: String(sec.title || 'Options').substring(0, 24),
                rows: sec.rows.slice(0, 10).map(row => ({
                  id: String(row.id).substring(0, 200),
                  title: String(row.title).substring(0, 24),
                  ...(row.description ? { description: String(row.description).substring(0, 72) } : {})
                }))
              }))
            }
          }
        };

        const metaData = await this.sendToMetaGraphApi(payload, creds);
        return { success: true, metaResponse: metaData, savedMsg };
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
   * Send horizontal scrollable carousel of project cards
   * cards: Array of { id, title, description, mediaUrl, buttonLabel }
   */
  static async sendCarouselCards(to, bodyText, cards = [], metadata = {}) {
    const cleanTo = String(to).replace(/[^0-9]/g, '');
    const normalizedCards = (cards || []).slice(0, 10).map((c, idx) => ({
      id: c.id || `card_${idx}`,
      title: c.title || `Project ${idx + 1}`,
      description: c.description || '',
      mediaUrl: c.mediaUrl || null,
      buttonLabel: c.buttonLabel || 'View Project'
    }));

    const summaryTitles = normalizedCards.map(c => `• ${c.title}`).join('\n');
    const savedMsg = db.addMessage({
      phone: cleanTo,
      userName: metadata.userName || 'Customer',
      message: `${bodyText}\n\n${summaryTitles}`,
      sender: metadata.sender || 'bot',
      msgType: 'interactive_carousel',
      rawPayload: { cards: normalizedCards, bodyText }
    });

    broadcastEvent('new_message', {
      phone: cleanTo,
      message: savedMsg,
      interactive: {
        type: 'carousel',
        bodyText,
        cards: normalizedCards
      }
    });

    const creds = this.getWhatsAppCredentials();
    if (creds.phoneNumberId && creds.accessToken) {
      try {
        const cardsWithMedia = await Promise.all(
          normalizedCards.map(async (card) => ({
            ...card,
            metaImage: await this.resolveMetaImage(card.mediaUrl, creds)
          }))
        );

        const canSendCarousel = cardsWithMedia.length >= 2 && cardsWithMedia.every(c => !!c.metaImage);

        if (canSendCarousel) {
          try {
            const carouselPayload = this.buildMetaCarouselPayload(cleanTo, bodyText, cardsWithMedia);
            const metaData = await this.sendToMetaGraphApi(carouselPayload, creds);
            return { success: true, metaResponse: metaData, savedMsg };
          } catch (carouselErr) {
            console.warn('[WhatsApp API] Carousel schema fallback to interactive list:', carouselErr.response?.data || carouselErr.message);
          }
        }

        const listPayload = this.buildMetaListFallbackPayload(cleanTo, bodyText, normalizedCards);
        const listData = await this.sendToMetaGraphApi(listPayload, creds);
        return { success: true, metaResponse: listData, fallbackList: true, savedMsg };
      } catch (err) {
        console.error(`[WhatsApp API] Error sending carousel/list to ${cleanTo}:`, err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message, savedMsg };
      }
    } else {
      console.log(`[WhatsApp Simulated Mode] Horizontal Carousel (${normalizedCards.length} cards) to ${cleanTo}`);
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

    const creds = this.getWhatsAppCredentials();
    if (creds.phoneNumberId && creds.accessToken) {
      try {
        const resolvedUrl = this.resolvePublicUrl(documentUrl, creds) || documentUrl;
        const metaData = await this.sendToMetaGraphApi({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanTo,
          type: 'document',
          document: {
            link: resolvedUrl,
            caption: caption,
            filename: filename
          }
        }, creds);
        return { success: true, metaResponse: metaData, savedMsg };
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

