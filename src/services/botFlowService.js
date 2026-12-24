const { WhatsAppService, broadcastEvent } = require('./whatsappService');
const AIService = require('./aiService');
const db = require('../database/db');
const config = require('../config/config');
const defaultBotFlow = require('../config/defaultBotFlow');

// In-memory user conversational session state
// Maps phone number -> { state: 'IDLE' | 'AWAITING_TICKET_DETAILS', temp: {} }
const userSessions = new Map();

class BotFlowService {
  /**
   * Helper to retrieve active bot flow configuration (from MongoDB or default)
   */
  static getFlowConfig() {
    try {
      const raw = db.getSetting('bot_flows_config');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const rawTree = parsed.flowTree && typeof parsed.flowTree === 'object' ? parsed.flowTree : {};
          const triggers = Array.isArray(rawTree.triggers) && rawTree.triggers.length > 0
            ? rawTree.triggers
            : defaultBotFlow.flowTree.triggers;

          return {
            flowTree: {
              triggers,
              rootNode: rawTree.rootNode && typeof rawTree.rootNode === 'object' ? rawTree.rootNode : null
            },
            welcome: parsed.welcome,
            mainMenu: parsed.mainMenu,
            sections: Array.isArray(parsed.sections) ? parsed.sections : []
          };
        }
      }
    } catch (e) {
      console.error('[BotFlow] Error parsing bot flow config:', e);
    }
    return defaultBotFlow;
  }

  /**
   * Normalize button replies array (supports both btn.replies[] and legacy single btn.child)
   */
  static getButtonReplies(btn) {
    if (!btn) return [];
    if (Array.isArray(btn.replies)) return btn.replies.filter(Boolean);
    return btn.child ? [btn.child] : [];
  }

  /**
   * Match configured welcome triggers + natural elongated greeting variants (e.g. hi, hii, hiii, helloo, heyy)
   */
  static matchesWelcomeTrigger(cleanInput, welcomeTriggers = []) {
    if (!cleanInput) return false;
    if (welcomeTriggers.includes(cleanInput)) return true;
    if (cleanInput === 'chat with us') return true;
    // Allow natural greeting variations like "hiii", "hiiii", "helloo", "heyyy", "hlo", "hi there"
    if (/^(h+i+|h+e+l+o+|h+e+y+|h+l+o+|namaste+)(\s+(there|sir|team|bot|nyati))?[!.]*$/i.test(cleanInput)) {
      return true;
    }
    return false;
  }

  /**
   * Get resume-flow buttons from user's configured Bot Flow tree (so Bot Flow resumes cleanly after AI answer)
   */
  static getResumeFlowButtons(flowConfig) {
    const rootButtons = Array.isArray(flowConfig?.flowTree?.rootNode?.buttons)
      ? flowConfig.flowTree.rootNode.buttons
          .filter(b => b && String(b.label || '').trim())
          .map((b, idx) => ({
            id: b.id || `btn_${idx}`,
            title: String(b.label).trim()
          }))
      : [];

    if (rootButtons.length > 0) {
      return rootButtons;
    }

    return [{ id: 'btn_welcome', title: '👋 Main Menu' }];
  }

  /**
   * Recursively locate a button node inside flowTree by its ID (returns { btn, parentNode, parentLabel })
   */
  static findTreeButtonContextById(node, targetId, parentNode = null, parentLabel = '') {
    if (!node || !Array.isArray(node.buttons)) return null;
    for (const btn of node.buttons) {
      if (btn.id === targetId) {
        return { btn, parentNode: node, parentLabel };
      }
      for (const childNode of this.getButtonReplies(btn)) {
        const nested = this.findTreeButtonContextById(childNode, targetId, node, btn.label || parentLabel);
        if (nested) return nested;
      }
    }
    return null;
  }

  /**
   * Recursively locate a button node inside flowTree by its ID
   */
  static findTreeButtonById(node, targetId) {
    const ctx = this.findTreeButtonContextById(node, targetId);
    return ctx ? ctx.btn : null;
  }

  /**
   * Recursively locate a button node inside flowTree by its exact label (for typed button names)
   */
  static findTreeButtonByLabel(node, targetLabel) {
    if (!node || !Array.isArray(node.buttons) || !targetLabel) return null;
    const normalizedTarget = String(targetLabel).trim().toLowerCase();
    if (!normalizedTarget) return null;
    for (const btn of node.buttons) {
      if (String(btn.label || '').trim().toLowerCase() === normalizedTarget) return btn;
      for (const childNode of this.getButtonReplies(btn)) {
        const nested = this.findTreeButtonByLabel(childNode, targetLabel);
        if (nested) return nested;
      }
    }
    return null;
  }

  /**
   * Detect whether a button or action represents a Callback Request
   */
  static isCallbackButton(label = '', buttonId = '') {
    const cleanLabel = String(label || '').trim();
    const cleanId = String(buttonId || '').trim().toLowerCase();
    if (cleanId === 'btn_callback' || cleanId === 'sec_callback' || cleanId === 'request_callback') {
      return true;
    }
    return /call\s*back|callback|request\s*(for\s*|a\s*)?call|call\s*me/i.test(cleanLabel);
  }

  /**
   * Detect whether a button or action represents a Site Visit request
   */
  static isSiteVisitButton(label = '', buttonId = '') {
    const cleanLabel = String(label || '').trim();
    const cleanId = String(buttonId || '').trim().toLowerCase();
    if (cleanId === 'btn_book_visit' || cleanId === 'sec_visit' || cleanId === 'site_visit') {
      return true;
    }
    return /site\s*visit|book\s*(a\s*)?visit|request\s*(for\s*|a\s*)?(site\s*)?visit/i.test(cleanLabel);
  }

  /**
   * Detect whether a button represents a 3D Model / Virtual Tour action
   */
  static is3dModelButton(label = '', buttonId = '') {
    const cleanLabel = String(label || '').trim();
    const cleanId = String(buttonId || '').trim().toLowerCase();
    if (cleanId.includes('3d') || cleanId.includes('virtual_tour')) {
      return true;
    }
    return /(?:3d|virtual\s*tour|model\s*3d|walkthrough)/i.test(cleanLabel);
  }

  /**
   * Normalize pasted 3D model URLs (supports <iframe src="...">, whitespace cleanup, and missing https://)
   */
  static normalizeExternalUrl(rawUrl) {
    let trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    const iframeMatch = trimmed.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeMatch && iframeMatch[1]) {
      trimmed = iframeMatch[1].trim();
    }
    trimmed = trimmed.replace(/\s+/g, '');
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  /**
   * Detect the project/site name from parent node context, message text, or active project session
   */
  static detectSiteName(parentLabel = '', nodeMessage = '', session = null) {
    const projects = db.getAllProjects();
    const combined = `${parentLabel || ''} ${nodeMessage || ''}`.toLowerCase();

    for (const p of projects) {
      const pNameLower = String(p.name || '').toLowerCase();
      const pCodeLower = String(p.code || '').toLowerCase();
      const tokens = pNameLower
        .split(/\s+/)
        .filter((t) => t.length > 3 && t !== 'nyati' && t !== 'luxury' && t !== 'estate' && t !== 'towers');
      if (
        (pNameLower && combined.includes(pNameLower)) ||
        (pCodeLower && combined.includes(pCodeLower)) ||
        tokens.some((t) => combined.includes(t))
      ) {
        return p.name;
      }
    }

    const cleanParent = String(parentLabel || '').trim();
    if (cleanParent && !/welcome|menu|main|home/i.test(cleanParent)) {
      return cleanParent;
    }

    if (session?.activeProjectId) {
      const activeProj = db.getProjectById(session.activeProjectId);
      if (activeProj?.name) return activeProj.name;
    }

    return 'General Site Visit';
  }

  /**
   * Create a Site Visit record with a 6-digit OTP and broadcast live event to Dashboard
   */
  static recordSiteVisitOtp(phone, customerName = 'Customer', siteName = 'General Site Visit', visitDate = 'Date Pending') {
    const visit = db.createSiteVisit({
      customer_name: customerName || 'Customer',
      customer_phone: phone,
      site_name: siteName || 'General Site Visit',
      visit_date: visitDate || 'Date Pending'
    });

    broadcastEvent('new_site_visit', {
      visitId: visit.id,
      visitRef: visit.visit_ref,
      otp: visit.otp,
      customerName: visit.customer_name,
      phone: visit.customer_phone,
      siteName: visit.site_name,
      visitDate: visit.visit_date,
      createdAt: visit.created_at
    });

    return visit;
  }

  /**
   * Create a High-Priority Callback Request ticket & broadcast real-time alert to Dashboard
   */
  static recordCallbackRequest(phone, customerName = 'Customer', buttonLabel = 'Request for Callback', session = null) {
    const displayName = customerName && customerName !== 'Customer' ? customerName : phone;
    const activeProj = session?.activeProjectId ? db.getProjectById(session.activeProjectId) : null;
    const timestampIst = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    const ticket = db.createTicket({
      phone,
      customer_name: customerName || 'Customer',
      project_name: activeProj?.name || 'Callback Request',
      category: 'Callback Request',
      priority: 'High',
      subject: `📞 Callback Request: ${displayName}`,
      description: `Customer "${customerName || 'Customer'}" (${phone}) clicked "${buttonLabel}" on WhatsApp at ${timestampIst}. Please call them back.`
    });

    broadcastEvent('new_ticket', {
      ticketId: ticket.id,
      ticketNumber: ticket.ticket_number,
      isCallback: true,
      category: 'Callback Request',
      priority: 'High',
      phone,
      customerName: customerName || 'Customer',
      buttonLabel,
      subject: `📞 Callback Request: ${displayName} (${phone})`,
      createdAt: new Date().toISOString()
    });

    return ticket;
  }

  /**
   * Send a configured Flow Tree node (1 or multiple photos + message + unlimited buttons)
   */
  static async sendTreeNode(phone, node, customerName = 'Customer') {
    if (!node) return null;
    const nameToDisplay = customerName && customerName !== 'Customer' ? customerName : '';
    const model3dUrl = this.normalizeExternalUrl(node.model3dUrl);
    const model3dLabel = String(node.model3dLabel || 'View 3D Model').trim() || 'View 3D Model';
    const body =
      String(node.message || '').replace(/\{name\}/g, nameToDisplay).trim() ||
      (model3dUrl ? 'Explore our interactive 3D model below:' : 'Choose an option below:');
    const mediaUrls = Array.isArray(node.mediaUrls) && node.mediaUrls.length > 0
      ? node.mediaUrls.filter(Boolean)
      : (node.mediaUrl ? [node.mediaUrl] : []);
    const primaryMediaUrl = mediaUrls[0] || null;
    const buttons = Array.isArray(node.buttons)
      ? node.buttons
          .filter(b => b && String(b.label || '').trim())
          .map((b, idx) => ({
            id: b.id || `btn_${idx}`,
            title: String(b.label).trim()
          }))
      : [];

    if (buttons.length === 0) {
      if (primaryMediaUrl) {
        await WhatsAppService.sendImageMessage(phone, primaryMediaUrl, body, {
          userName: customerName,
          sender: 'bot',
          mediaUrls,
          model3dUrl,
          model3dLabel
        });
      } else {
        await WhatsAppService.sendTextMessage(phone, body, {
          userName: customerName,
          sender: 'bot',
          model3dUrl,
          model3dLabel,
          rawPayload: model3dUrl ? { model3dUrl, model3dLabel } : null
        });
      }
      return { handled: true, flow: 'tree_node_leaf', nodeId: node.id };
    }

    await WhatsAppService.sendInteractiveButtons(
      phone,
      body,
      buttons,
      null,
      null,
      {
        userName: customerName,
        sender: 'bot',
        mediaUrl: primaryMediaUrl,
        mediaUrls,
        model3dUrl,
        model3dLabel
      }
    );
    return { handled: true, flow: 'tree_node', nodeId: node.id };
  }

  /**
   * Process incoming WhatsApp message
   */
  static async handleIncomingMessage({ from, text, interactiveId, userName = 'Customer', rawPayload = null }) {
    const phone = String(from).replace(/[^0-9]/g, '');

    // 1. Ensure user exists in DB
    const user = db.upsertUser(phone, userName);

    // 2. Save user message in conversation history
    const userMsg = db.addMessage({
      phone,
      userName: user.name || userName,
      message: text || interactiveId || '[Interactive Selection]',
      sender: 'user',
      msgType: interactiveId ? 'interactive_reply' : 'text',
      rawPayload
    });

    // Notify connected admin dashboard / simulator clients in real-time
    broadcastEvent('new_message', {
      phone,
      message: userMsg
    });

    // 3. Check if Human Agent Takeover is active
    if (user.is_human_takeover) {
      console.log(`[BotFlow] Human takeover active for ${phone}. Skipping auto-reply.`);
      return { handled: true, mode: 'human_takeover' };
    }

    // 4. Retrieve or initialize user session
    let session = userSessions.get(phone);
    if (!session) {
      session = { state: 'IDLE', temp: {} };
      userSessions.set(phone, session);
    }

    const cleanInput = (text || '').trim().toLowerCase();
    const actionId = interactiveId || '';
    const flowConfig = this.getFlowConfig();

    // 5. Welcome / Greetings Triggers (only when user types text, or clicks explicit welcome/restart buttons)
    const welcomeTriggers = (
      flowConfig.flowTree?.triggers ||
      flowConfig.welcome?.triggers ||
      defaultBotFlow.flowTree.triggers
    ).map(t => String(t).trim().toLowerCase());

    if (
      (!actionId && this.matchesWelcomeTrigger(cleanInput, welcomeTriggers)) ||
      actionId === 'btn_welcome' ||
      actionId === 'btn_restart'
    ) {
      session.state = 'IDLE';
      session.temp = {};
      return await this.sendWelcomeMenu(phone, user.name);
    }

    // 6. Guided steps (ticket submission or site visit booking when user sends a text reply)
    if (!actionId && session.state === 'AWAITING_TICKET_DETAILS') {
      return await this.processTicketSubmission(phone, text, user.name, session);
    }
    if (!actionId && session.state === 'AWAITING_SITE_VISIT') {
      return await this.processSiteVisitBooking(phone, text, user.name, session);
    }
    if (!actionId && session.state === 'AWAITING_SITE_VISIT_DATE' && session.temp?.siteVisitId) {
      const looksLikeQuestion = /\?|what|how|price|pricing|cost|carpet|rera|area|bhk|amenities|floor|kya|kitna|kahan/i.test(text || '');
      const matchesButton = flowConfig.flowTree?.rootNode
        ? this.findTreeButtonByLabel(flowConfig.flowTree.rootNode, text)
        : null;
      session.state = 'IDLE';

      if (!looksLikeQuestion && !matchesButton && cleanInput.length > 0 && cleanInput.length <= 80) {
        const updatedVisit = db.updateSiteVisit(session.temp.siteVisitId, { visit_date: String(text).trim() });
        session.temp = {};
        if (updatedVisit) {
          broadcastEvent('site_visit_updated', { visit: updatedVisit });
          await WhatsAppService.sendTextMessage(
            phone,
            `✅ *Site Visit Schedule Updated!*\n\n📅 *Visit Date/Time:* ${updatedVisit.visit_date}\n🏢 *Site:* ${updatedVisit.site_name}\n🔐 *Your Visit OTP:* *${updatedVisit.otp}*\n📋 *Ref:* #${updatedVisit.visit_ref}\n\nPlease show this OTP to our sales team at the site.`,
            { userName: user.name, sender: 'bot' }
          );
          return { handled: true, mode: 'site_visit_date_updated', visitRef: updatedVisit.visit_ref, otp: updatedVisit.otp };
        }
      }
      session.temp = {};
    }

    // 7. Interactive Button / List Click Actions
    if (actionId) {
      session.state = 'IDLE';
      return await this.handleActionClick(phone, actionId, user.name, session);
    }

    // 7b. If customer manually typed the exact label of a configured Flow Tree button (e.g. "Request for Callback")
    if (cleanInput && flowConfig.flowTree?.rootNode) {
      const typedTreeBtn = this.findTreeButtonByLabel(flowConfig.flowTree.rootNode, text);
      if (typedTreeBtn) {
        session.state = 'IDLE';
        return await this.handleActionClick(phone, typedTreeBtn.id, user.name, session);
      }
    }

    // 8. Custom Admin Section Keyword Triggers (Dynamic Sections if any)
    const sections = Array.isArray(flowConfig.sections) ? flowConfig.sections : [];
    if (cleanInput) {
      for (const sec of sections) {
        if (Array.isArray(sec.keywords) && sec.keywords.length > 0) {
          const matched = sec.keywords.some(kw => {
            const cleanKw = String(kw).trim().toLowerCase();
            return cleanKw.length > 0 && cleanInput.includes(cleanKw);
          });

          if (matched) {
            if (sec.replyType === 'projects_list') return await this.sendProjectsList(phone);
            if (sec.replyType === 'status_overview') return await this.sendProjectStatusOverview(phone);
            if (sec.replyType === 'site_visit') return await this.startSiteVisitBooking(phone);
            if (sec.replyType === 'raise_query') return await this.startRaiseQueryFlow(phone);

            // Standard text reply for custom section
            const replyButtons = Array.isArray(sec.buttons) && sec.buttons.length > 0
              ? sec.buttons.slice(0, 3)
              : [
                  { id: 'sec_projects', title: '🏢 Our Projects' },
                  { id: 'btn_menu_more', title: '📋 Main Menu' }
                ];

            await WhatsAppService.sendInteractiveButtons(
              phone,
              sec.reply,
              replyButtons,
              sec.title || 'Nyati Assistant',
              'Nyati Group',
              {
                userName: user.name,
                sender: 'bot',
                mediaUrl: sec.mediaUrl || null
              }
            );
            return { handled: true, mode: 'custom_section_keyword', rule: sec.title };
          }
        }
      }
    }

    // 9. Step 2 — AI Document/Brochure Fallback (Pause Bot Flow -> AI Answers from DB Files/PDFs -> Resume Bot Flow)
    let activeProjectId = session.activeProjectId || null;

    const allProjects = db.getAllProjects();
    for (const p of allProjects) {
      const pNameLower = p.name.toLowerCase();
      const pCodeLower = p.code.toLowerCase();
      const tokens = pNameLower.split(/\s+/).filter(t => t.length > 3 && t !== 'nyati' && t !== 'luxury' && t !== 'estate' && t !== 'towers');
      if (
        cleanInput.includes(pNameLower) ||
        cleanInput.includes(pCodeLower) ||
        tokens.some(t => cleanInput.includes(t))
      ) {
        activeProjectId = p.id;
        session.activeProjectId = p.id;
        break;
      }
    }

    const history = db.getConversationHistory(phone, 6);
    const aiResponse = await AIService.generateReply(text, phone, history, activeProjectId);

    // Step 3 — Auto-Resume Bot Flow: attach the customer's configured Bot Flow buttons so flow continues smoothly
    const resumeButtons = this.getResumeFlowButtons(flowConfig);
    await WhatsAppService.sendInteractiveButtons(
      phone,
      aiResponse.text,
      resumeButtons,
      '🤖 Nyati AI Assistant',
      'Bot Flow active — select an option or ask another question',
      {
        userName: user.name,
        sender: 'bot'
      }
    );

    // Reset session state to IDLE so Bot Flow stays active for the next click or message
    session.state = 'IDLE';

    return { 
      handled: true, 
      mode: 'ai_rag_and_resume_flow', 
      provider: aiResponse.provider, 
      activeProjectId,
      resumedWithButtons: resumeButtons.length
    };
  }

  /**
   * 1. Send Welcome Message + Interactive Quick Buttons / Menu
   */
  static async sendWelcomeMenu(phone, customerName = 'Customer') {
    const flowConfig = this.getFlowConfig();
    if (flowConfig.flowTree?.rootNode) {
      return await this.sendTreeNode(phone, flowConfig.flowTree.rootNode, customerName);
    }

    const nameToDisplay = customerName && customerName !== 'Customer' ? customerName : '';
    const fallbackMsg = `Namaste${nameToDisplay ? ' ' + nameToDisplay : ''}! Welcome to *Nyati Group*! 🏗️\n\nConfigure your Welcome flow inside *Bot Flow & Replies* to customize this message and buttons.`;
    await WhatsAppService.sendTextMessage(phone, fallbackMsg, { userName: customerName, sender: 'bot' });
    return { handled: true, flow: 'welcome_empty' };
  }

  /**
   * Send Horizontal Scrollable Project Cards Carousel when Main Menu is clicked
   */
  static async sendFullListMenu(phone) {
    const flowConfig = this.getFlowConfig();
    const mainMenu = flowConfig.mainMenu || defaultBotFlow.mainMenu;
    const configuredItems = Array.isArray(mainMenu.items) ? mainMenu.items : [];

    let cards = [];
    if (configuredItems.length > 0) {
      cards = configuredItems.slice(0, 10).map((item, idx) => ({
        id: item.id || `menu_item_${idx}`,
        title: item.title || `Project ${idx + 1}`,
        description: item.description || item.reply || '',
        mediaUrl: item.mediaUrl || null,
        buttonLabel: 'View Project'
      }));
    } else {
      const projects = db.getAllProjects();
      cards = projects.slice(0, 10).map(p => ({
        id: `proj_${p.id}`,
        title: p.name,
        description: `${p.category} • ${p.location} • ${p.progress}% Complete`,
        mediaUrl: p.image_url || null,
        buttonLabel: 'View Project'
      }));
    }

    await WhatsAppService.sendCarouselCards(
      phone,
      mainMenu.body || 'Explore our projects below (scroll horizontally) and click View Project for details:',
      cards
    );

    return { handled: true, flow: 'full_menu_carousel', count: cards.length };
  }

  /**
   * Handle Click Callbacks
   */
  static async handleActionClick(phone, actionId, customerName, session) {
    const flowConfig = this.getFlowConfig();

    // Check Flow Tree button click first (supports multiple replies & unlimited nested levels)
    if (flowConfig.flowTree?.rootNode) {
      const matchedCtx = this.findTreeButtonContextById(flowConfig.flowTree.rootNode, actionId);
      const matchedTreeBtn = matchedCtx?.btn;
      if (matchedTreeBtn) {
        const isCallback = this.isCallbackButton(matchedTreeBtn.label, matchedTreeBtn.id);
        const isSiteVisit = this.isSiteVisitButton(matchedTreeBtn.label, matchedTreeBtn.id);
        let callbackTicket = null;
        let siteVisitRecord = null;

        if (isCallback) {
          callbackTicket = this.recordCallbackRequest(phone, customerName, matchedTreeBtn.label, session);
        }

        if (isSiteVisit) {
          const detectedSite = this.detectSiteName(
            matchedCtx?.parentLabel || '',
            matchedCtx?.parentNode?.message || '',
            session
          );
          siteVisitRecord = this.recordSiteVisitOtp(phone, customerName, detectedSite, 'Date Pending');
          session.state = 'AWAITING_SITE_VISIT_DATE';
          session.temp = { siteVisitId: siteVisitRecord.id, startedAt: Date.now() };
        }

        const replies = this.getButtonReplies(matchedTreeBtn);
        const is3dButton = this.is3dModelButton(matchedTreeBtn.label, matchedTreeBtn.id);
        const parent3dUrl = this.normalizeExternalUrl(matchedCtx?.parentNode?.model3dUrl);
        const parent3dLabel =
          String(matchedCtx?.parentNode?.model3dLabel || matchedTreeBtn.label || 'View 3D Model').trim() ||
          'View 3D Model';

        if (replies.length > 0) {
          const hasChild3dUrl = replies.some((r) => Boolean(this.normalizeExternalUrl(r?.model3dUrl)));
          for (let idx = 0; idx < replies.length; idx++) {
            const replyNode = replies[idx];
            const nodeToSend =
              idx === 0 && is3dButton && !hasChild3dUrl && parent3dUrl
                ? { ...replyNode, model3dUrl: parent3dUrl, model3dLabel: parent3dLabel }
                : replyNode;
            await this.sendTreeNode(phone, nodeToSend, customerName);
          }
          if (siteVisitRecord) {
            await WhatsAppService.sendTextMessage(
              phone,
              `🎫 *Site Visit Confirmed — Your OTP: *${siteVisitRecord.otp}*\n\n🏢 *Site:* ${siteVisitRecord.site_name}\n🔐 *Visit OTP:* *${siteVisitRecord.otp}*\n📋 *Ref ID:* #${siteVisitRecord.visit_ref}\n\nPlease share this OTP with our sales team upon arrival.\n📅 _Reply with your preferred Visit Date & Time (e.g. "Tomorrow 11 AM") to update your schedule!_`,
              { userName: customerName, sender: 'bot', rawPayload: { type: 'site_visit_otp', visitId: siteVisitRecord.id, otp: siteVisitRecord.otp } }
            );
          }
          return {
            handled: true,
            flow: 'tree_node',
            buttonId: matchedTreeBtn.id,
            count: replies.length,
            callbackTicketNumber: callbackTicket?.ticket_number || null,
            siteVisitOtp: siteVisitRecord?.otp || null,
            siteVisitRef: siteVisitRecord?.visit_ref || null
          };
        }

        if (is3dButton && parent3dUrl) {
          await WhatsAppService.sendTextMessage(
            phone,
            `🧊 *Interactive 3D Virtual Tour*\n\nClick the button below to open the 3D model directly in your browser:\n${parent3dUrl}`,
            {
              userName: customerName,
              sender: 'bot',
              model3dUrl: parent3dUrl,
              model3dLabel: parent3dLabel,
              rawPayload: { model3dUrl: parent3dUrl, model3dLabel: parent3dLabel }
            }
          );
          return {
            handled: true,
            flow: 'tree_node_3d_parent',
            buttonId: matchedTreeBtn.id,
            model3dUrl: parent3dUrl
          };
        }

        const fallbackReply = isSiteVisit
          ? `🎫 *Site Visit Confirmed — Your OTP: *${siteVisitRecord.otp}*\n\n🏢 *Site:* ${siteVisitRecord.site_name}\n🔐 *Visit OTP:* *${siteVisitRecord.otp}*\n📋 *Ref ID:* #${siteVisitRecord.visit_ref}\n\nPlease share this OTP with our sales team upon arrival.\n\n📅 _Reply with your preferred Visit Date & Time (e.g. "Saturday 11 AM" or "26 Dec, 4 PM") to update your schedule!_`
          : isCallback
          ? `📞 *Callback Request Received!*\n\nThank you *${customerName || 'Customer'}*! Our sales relationship team has been notified (Ref: *#${callbackTicket.ticket_number}*) and will call you shortly on *${phone}*.`
          : `Thank you for selecting *${matchedTreeBtn.label}*. Our team will assist you shortly!`;

        await WhatsAppService.sendTextMessage(
          phone,
          fallbackReply,
          {
            userName: customerName,
            sender: 'bot',
            rawPayload: siteVisitRecord ? { type: 'site_visit_otp', visitId: siteVisitRecord.id, otp: siteVisitRecord.otp } : null
          }
        );
        return {
          handled: true,
          flow: isSiteVisit ? 'site_visit_otp' : isCallback ? 'callback_requested' : 'tree_button_no_child',
          buttonId: matchedTreeBtn.id,
          callbackTicketNumber: callbackTicket?.ticket_number || null,
          siteVisitOtp: siteVisitRecord?.otp || null,
          siteVisitRef: siteVisitRecord?.visit_ref || null
        };
      }
    }

    if (this.isCallbackButton('', actionId)) {
      const callbackTicket = this.recordCallbackRequest(phone, customerName, 'Request for Callback', session);
      await WhatsAppService.sendTextMessage(
        phone,
        `📞 *Callback Request Received!*\n\nThank you *${customerName || 'Customer'}*! Our sales team has been notified (Ref: *#${callbackTicket.ticket_number}*) and will call you shortly on *${phone}*.`,
        { userName: customerName, sender: 'bot' }
      );
      return { handled: true, flow: 'callback_requested', callbackTicketNumber: callbackTicket.ticket_number };
    }

    // Check if selecting a specific project (e.g. proj_proj-1)
    if (actionId.startsWith('proj_')) {
      const projId = actionId.replace('proj_', '');
      session.activeProjectId = projId;
      return await this.sendProjectDetails(phone, projId);
    }

    if (actionId === 'btn_menu_more' || actionId === 'btn_menu' || actionId === 'menu') {
      return await this.sendFullListMenu(phone);
    }

    if (actionId === 'btn_welcome' || actionId === 'welcome' || actionId === 'btn_restart') {
      return await this.sendWelcomeMenu(phone, customerName);
    }

    // Check configured Main Menu project cards (when user clicks "View Project" on a card)
    const matchedMenuItem = (flowConfig.mainMenu?.items || []).find(item => item.id === actionId);
    if (matchedMenuItem) {
      const fullDetails = (matchedMenuItem.reply || '').trim() || (matchedMenuItem.description || '').trim() || `Details for *${matchedMenuItem.title}*`;

      await WhatsAppService.sendInteractiveButtons(
        phone,
        fullDetails,
        [
          { id: 'sec_visit', title: '🚗 Book Site Visit' },
          { id: 'btn_menu_more', title: '📋 Main Menu' },
          { id: 'sec_query', title: '📝 Ask Question' }
        ],
        matchedMenuItem.title || 'Project Details',
        'Nyati Group',
        {
          userName: customerName,
          sender: 'bot',
          mediaUrl: matchedMenuItem.mediaUrl || null
        }
      );
      return { handled: true, flow: 'main_menu_item', itemId: matchedMenuItem.id };
    }

    if (actionId === 'btn_projects' || actionId === 'sec_projects' || actionId === 'menu_projects') {
      return await this.sendProjectsList(phone);
    }

    if (actionId === 'btn_status' || actionId === 'sec_status' || actionId === 'menu_status') {
      return await this.sendProjectStatusOverview(phone);
    }

    if (actionId === 'btn_query' || actionId === 'sec_query' || actionId === 'menu_query') {
      return await this.startRaiseQueryFlow(phone);
    }

    if (actionId === 'btn_book_visit' || actionId === 'sec_visit') {
      return await this.startSiteVisitBooking(phone);
    }

    // Dynamic Section Check by ID (e.g. sec_projects, sec_pricing, sec_loans, sec_custom_...)
    const matchedSec = (flowConfig.sections || []).find(s => s.id === actionId);
    if (matchedSec) {
      if (matchedSec.replyType === 'projects_list') return await this.sendProjectsList(phone);
      if (matchedSec.replyType === 'status_overview') return await this.sendProjectStatusOverview(phone);
      if (matchedSec.replyType === 'site_visit') return await this.startSiteVisitBooking(phone);
      if (matchedSec.replyType === 'raise_query') return await this.startRaiseQueryFlow(phone);

      // Custom message reply with optional photo and configured buttons
      const replyButtons = Array.isArray(matchedSec.buttons) && matchedSec.buttons.length > 0
        ? matchedSec.buttons.slice(0, 3)
        : [
            { id: 'sec_projects', title: '🏢 Our Projects' },
            { id: 'btn_menu_more', title: '📋 Main Menu' }
          ];

      await WhatsAppService.sendInteractiveButtons(
        phone,
        matchedSec.reply,
        replyButtons,
        matchedSec.title || 'Nyati Assistant',
        'Nyati Group',
        {
          userName: customerName,
          sender: 'bot',
          mediaUrl: matchedSec.mediaUrl || null
        }
      );
      return { handled: true, flow: 'custom_section', sectionId: matchedSec.id };
    }

    return await this.sendWelcomeMenu(phone, customerName);
  }

  /**
   * 2. Send Projects List
   */
  static async sendProjectsList(phone) {
    const projects = db.getAllProjects();
    if (!Array.isArray(projects) || projects.length === 0) {
      await WhatsAppService.sendInteractiveButtons(
        phone,
        'Currently no active projects are listed. Please reach out to our sales team or open the Main Menu.',
        [
          { id: 'sec_visit', title: '🚗 Book Site Visit' },
          { id: 'sec_query', title: '📝 Raise Query' },
          { id: 'btn_menu_more', title: '📋 Main Menu' }
        ],
        '🏢 Our Projects',
        'Nyati Group'
      );
      return { handled: true, flow: 'projects_list_empty' };
    }

    const sections = [
      {
        title: 'Active Projects',
        rows: projects.slice(0, 10).map(p => ({
          id: `proj_${p.id}`,
          title: p.name.substring(0, 24),
          description: `${p.category} | ${p.progress}% Done | ${p.location}`.substring(0, 72)
        }))
      }
    ];

    await WhatsAppService.sendInteractiveList(
      phone,
      `Here are our premier ongoing projects. Select any project to view live milestones, RERA number, and brochure:`,
      'View Projects',
      sections,
      '🏢 Landmark Developments',
      'Click to view project specs'
    );

    return { handled: true, flow: 'projects_list' };
  }

  /**
   * Project Details View
   */
  static async sendProjectDetails(phone, projectId) {
    const p = db.getProjectByIdOrCode(projectId);
    if (!p) {
      return await WhatsAppService.sendTextMessage(phone, `Sorry, project details could not be found.`);
    }

    const milestoneSummary = p.milestones && p.milestones.length > 0
      ? p.milestones.map(m => `• ${m.title}: *${m.status}* (${m.date})`).join('\n')
      : 'Structural execution in progress.';

    let detailsMsg = `🏗️ *${p.name}* (${p.code})
📁 *Category:* ${p.category}
📍 *Location:* ${p.location}
📊 *Current Progress:* *${p.progress}%* Completed
🏗️ *Construction Status:* ${p.status}
📅 *Handover Date:* ${p.handover_date}
📜 *RERA Reg:* ${p.rera_number}
💰 *Est. Value / Budget:* ${p.budget}

📋 *Key Milestones:*
${milestoneSummary}

📝 *Description:*
${p.description || ''}`;

    if (detailsMsg.length > 1020) {
      detailsMsg = `${detailsMsg.slice(0, 1017)}...`;
    }

    const buttons = [
      { id: 'btn_book_visit', title: '📅 Book Site Visit' },
      { id: 'sec_status', title: '📊 Check Status' },
      { id: 'btn_menu_more', title: '📋 Main Menu' }
    ];

    const projectPhoto = p.image_url || 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1000&q=80';

    await WhatsAppService.sendInteractiveButtons(
      phone,
      detailsMsg,
      buttons,
      `🏢 ${p.name}`,
      'Nyati Group',
      {
        userName: 'Customer',
        sender: 'bot',
        mediaUrl: projectPhoto
      }
    );

    return { handled: true, flow: 'project_details', projectId };
  }

  /**
   * 3. Send Project Status Overview
   */
  static async sendProjectStatusOverview(phone) {
    const projects = db.getAllProjects();

    let text = `📊 *Live Construction Status Update*\n\nReal-time monitoring from site engineers:\n\n`;

    for (const p of projects) {
      const progressBar = this.generateProgressBar(p.progress);
      text += `🏢 *${p.name}*\n${progressBar} *${p.progress}%*\n📍 ${p.location}\n⚙️ Status: ${p.status}\n📅 Handover: *${p.handover_date}*\n\n`;
    }

    text += `_For detailed structural milestone reports, select any project from Our Projects menu._`;

    if (text.length > 1020) {
      text = `${text.slice(0, 1017)}...`;
    }

    const buttons = [
      { id: 'sec_projects', title: '🏢 View Projects' },
      { id: 'sec_query', title: '📝 Raise Query' },
      { id: 'btn_menu_more', title: '📋 Main Menu' }
    ];

    await WhatsAppService.sendInteractiveButtons(phone, text, buttons, '📊 Construction Progress');
    return { handled: true, flow: 'status_overview' };
  }

  /**
   * 4. Raise a Query / Ticket Workflow
   */
  static async startRaiseQueryFlow(phone) {
    const session = userSessions.get(phone) || { state: 'IDLE', temp: {} };
    session.state = 'AWAITING_TICKET_DETAILS';
    session.temp = { startedAt: Date.now() };
    userSessions.set(phone, session);

    const promptText = `📝 *Raise a Query / Customer Grievance*\n\nPlease type your question, issue, or complaint below in one message.\n\n_Example: "Nyati Elysia Tower B 14th floor plaster work inspection request"_ or _"TDS acknowledgment receipt chahiye"_.\n\nOur system will instantly generate a verified Ticket ID for you.`;

    await WhatsAppService.sendTextMessage(phone, promptText);
    return { handled: true, flow: 'start_query' };
  }

  static async processTicketSubmission(phone, userMessage, customerName, session) {
    // Reset state
    session.state = 'IDLE';

    // Create ticket in database
    const ticket = db.createTicket({
      phone,
      customer_name: customerName,
      subject: userMessage.substring(0, 60),
      description: userMessage,
      category: 'Customer Grievance / Query',
      priority: 'Medium'
    });

    // Notify connected Admin Dashboard in real-time
    broadcastEvent('new_ticket', {
      ticketNumber: ticket.ticket_number,
      phone,
      customerName,
      subject: userMessage
    });

    const reply = `✅ *Ticket Registered Successfully!*\n\n` +
      `🎫 *Ticket ID:* *#${ticket.ticket_number}*\n` +
      `👤 *Customer:* ${customerName}\n` +
      `📝 *Summary:* "${userMessage.substring(0, 100)}"\n` +
      `⏱️ *Expected Resolution SLA:* Within 24-48 business hours.\n\n` +
      `Our project support and engineering team has been notified. You can track this ticket anytime by replying with *#${ticket.ticket_number}*.\n\nType *Menu* to return to main options.`;

    await WhatsAppService.sendInteractiveButtons(
      phone,
      reply,
      [
        { id: 'sec_projects', title: '🏢 View Projects' },
        { id: 'btn_menu_more', title: '📋 Main Menu' },
        { id: 'btn_welcome', title: '👋 Home' }
      ],
      '✅ Ticket Created',
      'Nyati Support SLA'
    );
    return { handled: true, flow: 'ticket_created', ticketNumber: ticket.ticket_number };
  }

  static async startSiteVisitBooking(phone) {
    const session = userSessions.get(phone) || { state: 'IDLE', temp: {} };
    session.state = 'AWAITING_SITE_VISIT';
    session.temp = { startedAt: Date.now() };
    userSessions.set(phone, session);

    const text = `📅 *Schedule a Project Site Visit*\n\nPlease reply with your preferred project name and suitable date & time.\n\n_Example: "Nyati Elysia, Saturday 11 AM, 2 persons"_\n\nOur sales relationship team will confirm your gate pass and complimentary chauffeur service!`;
    await WhatsAppService.sendTextMessage(phone, text);
    return { handled: true, flow: 'site_visit' };
  }

  static async processSiteVisitBooking(phone, userMessage, customerName, session) {
    session.state = 'IDLE';

    const detectedSite = this.detectSiteName(userMessage, userMessage, session);
    const visit = this.recordSiteVisitOtp(phone, customerName, detectedSite, String(userMessage || '').substring(0, 120));

    const reply = `✅ *Site Visit Request Confirmed!*\n\n` +
      `🔐 *Your Site Visit OTP:* *${visit.otp}*\n` +
      `🎫 *Visit Ref ID:* *#${visit.visit_ref}*\n` +
      `🏢 *Site:* ${visit.site_name}\n` +
      `👤 *Visitor:* ${customerName}\n` +
      `📅 *Details:* "${userMessage.substring(0, 120)}"\n\n` +
      `Please show this OTP (*${visit.otp}*) to our sales team upon arrival at the site.`;

    await WhatsAppService.sendInteractiveButtons(
      phone,
      reply,
      [
        { id: 'btn_welcome', title: '👋 Main Menu' }
      ],
      '🚗 Site Visit Booked',
      'Nyati Sales Concierge',
      { userName: customerName, sender: 'bot' }
    );
    return { handled: true, flow: 'site_visit_booked', siteVisitOtp: visit.otp, siteVisitRef: visit.visit_ref };
  }

  /**
   * Helper to render visual progress bar
   */
  static generateProgressBar(percent) {
    const totalBars = 10;
    const filled = Math.min(10, Math.max(0, Math.round(percent / 10)));
    const empty = totalBars - filled;
    return '🟩'.repeat(filled) + '⬜'.repeat(empty);
  }
}

module.exports = BotFlowService;
