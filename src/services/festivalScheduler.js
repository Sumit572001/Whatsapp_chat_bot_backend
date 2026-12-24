const db = require('../database/db');
const { WhatsAppService, broadcastEvent } = require('./whatsappService');
const AIService = require('./aiService');
const config = require('../config/config');

class FestivalScheduler {
  static intervalId = null;
  static isRunning = false;

  /**
   * Start automated background cron checker (runs every 30 seconds)
   * Specifically monitors 12:00 AM (00:00 IST) for scheduled festivals
   */
  static startScheduler() {
    if (this.intervalId) return;

    console.log('[Festival Scheduler] Background 12:00 AM midnight monitor initialized.');

    // Check immediately on startup
    this.checkAndDispatchFestivals();

    // Check every 30 seconds
    this.intervalId = setInterval(() => {
      this.checkAndDispatchFestivals();
    }, 30000);
  }

  static stopScheduler() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * Evaluates if today's festival is ready for 12:00 AM midnight dispatch
   */
  static async checkAndDispatchFestivals() {
    if (this.isRunning) return;
    this.isRunning = true;

    try {
      const now = new Date();
      // Format current date in IST timezone ('YYYY-MM-DD')
      const istDate = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      
      // Get current hours and minutes in IST
      const timeParts = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }).split(':');
      const hours = parseInt(timeParts[0], 10);
      const minutes = parseInt(timeParts[1], 10);

      // Check if current time is within the midnight window (00:00 to 00:05)
      const isMidnightWindow = (hours === 0 && minutes <= 5);

      if (isMidnightWindow) {
        const pendingFestivals = db.getPendingFestivalsForToday(istDate);

        for (const fest of pendingFestivals) {
          console.log(`[Festival Scheduler] 12:00 AM Midnight Trigger: Dispatching "${fest.name}" to all WhatsApp users...`);
          await this.dispatchFestival(fest);
        }
      }
    } catch (err) {
      console.error('[Festival Scheduler] Check error:', err.message);
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Dispatches a festival greeting to ALL customers who ever used the Nyati chatbot
   * @param {Object} festival - Festival record from database
   */
  static async dispatchFestival(festival) {
    try {
      // 1. Fetch every customer phone that has ever interacted with the chatbot
      const customers = db.getAllCustomerPhones();

      if (!customers || customers.length === 0) {
        console.log(`[Festival Dispatch] No registered customer phone numbers found yet.`);
        db.markFestivalSent(festival.id, 0);
        return { success: true, count: 0 };
      }

      console.log(`[Festival Dispatch] Sending "${festival.name}" to ${customers.length} total customer(s)...`);

      let deliveredCount = 0;

      for (const cust of customers) {
        const cleanPhone = cust.phone ? String(cust.phone).trim() : '';
        if (!cleanPhone) continue;

        const customerName = cust.name || 'Valued Customer';
        
        // Prepare personalized message (1-2 lines)
        let personalizedMsg = festival.greeting_message;
        if (personalizedMsg.includes('{name}')) {
          personalizedMsg = personalizedMsg.replace(/\{name\}/g, customerName);
        }

        try {
          await WhatsAppService.sendInteractiveButtons(
            cleanPhone,
            personalizedMsg,
            [{ id: 'btn_welcome', title: 'Chat With Us' }],
            null,
            'Nyati Group',
            {
              userName: customerName,
              sender: 'bot',
              mediaUrl: festival.image_url,
              mediaUrls: festival.image_url ? [festival.image_url] : [],
              rawPayload: {
                festivalId: festival.id,
                festivalName: festival.name,
                isAutomatedWish: true
              }
            }
          );
          deliveredCount++;
        } catch (msgErr) {
          console.warn(`[Festival Dispatch] Could not send to ${cleanPhone}:`, msgErr.message);
        }
      }

      // 2. Mark festival as Sent in database
      const updatedFest = db.markFestivalSent(festival.id, deliveredCount);

      // 3. Notify connected admin dashboard / simulator clients via WebSocket
      broadcastEvent('festival_dispatched', {
        festival: updatedFest,
        count: deliveredCount,
        dispatchedAt: new Date().toISOString()
      });

      console.log(`[Festival Dispatch] Completed! "${festival.name}" delivered to ${deliveredCount} customer(s).`);
      return { success: true, count: deliveredCount, festival: updatedFest };
    } catch (error) {
      console.error(`[Festival Dispatch] Error dispatching ${festival.name}:`, error);
      throw error;
    }
  }

  /**
   * Manually trigger instant test broadcast from Admin Dashboard
   * @param {string} festivalId 
   * @param {string|null} testPhone - Optional specific phone number (or all customers if null)
   */
  static async triggerManualBroadcast(festivalId, testPhone = null) {
    const festival = db.getFestivalById(festivalId);
    if (!festival) {
      throw new Error('Festival not found with id: ' + festivalId);
    }

    if (testPhone) {
      // Send test to a single target phone / simulator
      const cleanPhone = String(testPhone).trim();
      const res = await WhatsAppService.sendInteractiveButtons(
        cleanPhone,
        festival.greeting_message,
        [{ id: 'btn_welcome', title: 'Chat With Us' }],
        null,
        'Nyati Group',
        {
          userName: 'Test User',
          sender: 'bot',
          mediaUrl: festival.image_url,
          mediaUrls: festival.image_url ? [festival.image_url] : [],
          rawPayload: { festivalId: festival.id, festivalName: festival.name, isTest: true }
        }
      );
      return { success: true, test: true, phone: cleanPhone, result: res };
    }

    // Broadcast to all registered customers
    return await this.dispatchFestival(festival);
  }

  /**
   * Uses Google Gemini AI to generate a strictly 1 to 2 line official festival wish
   * from "Nyati Group" to the client/customer
   */
  static async generateAIWish(festivalName, festivalDate) {
    const geminiKey = config.ai.geminiApiKey || db.getSetting('gemini_api_key');

    const prompt = `Write an official festive greeting message from "Nyati Group" (Luxury Real Estate & Construction) to our valued clients for the festival "${festivalName}".

CRITICAL REQUIREMENTS:
1. STRICT LENGTH CONSTRAINT: The message MUST be strictly 1 to 2 lines only (maximum 35-40 words). Never write 4-5 lines.
2. The wish is specifically from "Nyati Group" to the "client/customer".
3. Include 2-3 suitable festive emojis (e.g., 🪔, 🎨, 🌸, ✨, 🌟, 🌺).
4. Tone: Warm, dignified, respectful, and prosperous.
5. If the festival is typically celebrated in Hindi/Hinglish (like Holi, Diwali, Ganesh Chaturthi), keep it in natural dignified English or bilingual English with heartfelt greetings.
6. Return ONLY the greeting text. Do not include markdown quotes, explanations, or titles.`;

    if (geminiKey) {
      try {
        const reply = await AIService.callGemini(prompt, 'You are an expert executive communications writer for Nyati Group luxury real estate.', geminiKey, []);
        if (reply && reply.trim()) {
          // Ensure it's trimmed and strictly max 2 lines
          const lines = reply.trim().split('\n').filter(l => l.trim().length > 0);
          return lines.slice(0, 2).join('\n');
        }
      } catch (err) {
        console.warn('[Festival AI] Gemini wish generation failed:', err.message);
      }
    }

    // High quality fallback wish if AI key is unavailable or times out
    return `✨ Warm greetings from Nyati Group on the auspicious occasion of ${festivalName}! May this celebration bless you and your family with boundless joy, good health, and prosperous beginnings. 🌸`;
  }
}

module.exports = FestivalScheduler;
