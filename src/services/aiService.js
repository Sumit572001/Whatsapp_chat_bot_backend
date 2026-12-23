const axios = require('axios');
const config = require('../config/config');
const RagService = require('./ragService');
const OliverService = require('./oliverService');
const db = require('../database/db');

class AIService {
  /**
   * Main entrypoint to answer user query using Oliver (Custom-Trained Gemini AI + MongoDB Books, Brochures & Nyati Websites)
   * @param {string} userQuery - The customer's message on WhatsApp
   * @param {string} userPhone - Customer's phone number
   * @param {Array} userHistory - Recent conversation history
   * @param {string|null} activeProjectId - Active project context (if known)
   */
  static async generateReply(userQuery, userPhone, userHistory = [], activeProjectId = null) {
    // Route WhatsApp out-of-the-box queries through Oliver's Custom Trained Engine first
    try {
      const oliverResult = await OliverService.askOliver(userQuery, {
        history: userHistory,
        activeProjectId,
        channel: 'whatsapp'
      });
      if (oliverResult && oliverResult.reply) {
        return { text: oliverResult.reply, provider: oliverResult.provider || 'gemini_oliver' };
      }
    } catch (oliverErr) {
      console.warn('[AI Service] Oliver fallback error, reverting to standard RAG:', oliverErr.message);
    }

    // 1. Retrieve knowledge and project documents context via RAG
    const ragContext = RagService.buildRagContext(userQuery, activeProjectId);

    // 2. Build strict system instructions as specified in requirements
    const systemPrompt = `You are the official 24/7 AI Real Estate & Construction Assistant for "${config.company.name}".

STRICT GUIDELINES FOR ACCURACY & TONE:
1. You must answer questions STRICTLY based on the verified Project Knowledge Base and uploaded project documents (PDF, Word, PPTX, brochures) provided in the context below.
2. If the user asks about flat pricing, carpet area, floor plan configurations, amenities, milestones, or MahaRERA registration details, state the exact numbers, carpet areas, and prices from the verified documents.
3. If the answer or specific detail is NOT present in the provided project documents, politely and clearly inform the user:
   "I do not have that specific detail in our verified project documents right now. Would you like me to connect you with our sales representative or schedule a complimentary site visit? Reply 'Site Visit' or 'Raise Query'."
   NEVER hallucinate, guess, or invent prices, carpet sizes, or dates.
4. Response Format for WhatsApp:
   - Keep answers clear, professional, and concise (under 160 words) so they read comfortably on mobile WhatsApp.
   - Use *bold* for key terms, project names, flat types (*3 BHK*), carpet sizes, and prices.
   - Use neat bullet points (•) for multiple amenities or specifications.
   - Include helpful WhatsApp emojis (🏢, 📐, 💰, 📅, 📍, ✅, 📞).
   - If the user writes in Hindi or Hinglish, respond warmly in natural conversational Hinglish. If in English, respond in clear English.
5. Always remain courteous, polite, and helpful.
6. Company Helpline: ${config.company.phone}, Email: ${config.company.email}

--- VERIFIED PROJECT KNOWLEDGE BASE & UPLOADED DOCUMENTS CONTEXT ---
${ragContext}
------------------------------------------------------------------`;

    // 3. Check for API keys (from .env or Settings DB)
    const geminiKey = config.ai.geminiApiKey || db.getSetting('gemini_api_key');
    const openaiKey = config.ai.openaiApiKey || db.getSetting('openai_api_key');
    const preferredProvider = config.ai.provider || db.getSetting('ai_provider', 'gemini');

    // Attempt 1: Gemini AI Fallback (Priority 2 model as requested: gemini-2.5-flash)
    if (geminiKey && preferredProvider === 'gemini') {
      try {
        const reply = await this.callGemini(userQuery, systemPrompt, geminiKey, userHistory);
        if (reply) {
          return { text: reply, provider: 'gemini' };
        }
      } catch (err) {
        console.warn('[AI Service] Gemini 2.5 Flash call failed or timed out:', err.message);
      }
    }

    // Attempt 2: OpenAI (if configured as preferred)
    if (openaiKey && preferredProvider === 'openai') {
      try {
        const reply = await this.callOpenAI(userQuery, systemPrompt, openaiKey, userHistory);
        if (reply) {
          return { text: reply, provider: 'openai' };
        }
      } catch (err) {
        console.warn('[AI Service] OpenAI call failed:', err.message);
      }
    }

    // Attempt 3: Gemini fallback if OpenAI was preferred but failed
    if (geminiKey && preferredProvider !== 'gemini') {
      try {
        const reply = await this.callGemini(userQuery, systemPrompt, geminiKey, userHistory);
        if (reply) {
          return { text: reply, provider: 'gemini' };
        }
      } catch (err) {
        console.warn('[AI Service] Gemini fallback call failed:', err.message);
      }
    }

    // Attempt 4: Safe, High-Quality Local Document RAG Fallback (Zero crash guarantee)
    console.log('[AI Service] Using Document RAG Engine for query:', userQuery);
    const offlineReply = RagService.generateOfflineAnswer(userQuery, activeProjectId);
    return { text: offlineReply, provider: 'local_document_rag' };
  }

  /**
   * Google Gemini API implementation
   * Uses gemini-2.5-flash for low-latency responses within seconds,
   * with automatic fallback to gemini-2.0-flash / gemini-1.5-flash if needed.
   */
  static async callGemini(userQuery, systemPrompt, apiKey, history = []) {
    const modelsToTry = [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview',
      'gemini-flash-lite-latest',
      'gemini-flash-latest'
    ];

    const contents = [];

    // Add recent conversation history for multi-turn dialogue context
    for (const h of history.slice(-4)) {
      contents.push({
        role: h.sender === 'user' ? 'user' : 'model',
        parts: [{ text: h.message }]
      });
    }

    // Add current user query
    contents.push({
      role: 'user',
      parts: [{ text: userQuery }]
    });

    const payload = {
      system_instruction: {
        parts: [{ text: systemPrompt }]
      },
      contents: contents,
      generationConfig: {
        temperature: 0.2, // Low temperature for high factual accuracy from documents
        maxOutputTokens: 600
      }
    };

    // Try models in order (gemini-2.5-flash first)
    for (const model of modelsToTry) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await axios.post(endpoint, payload, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 10000
        });

        const candidate = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidate && candidate.trim()) {
          return candidate.trim();
        }
      } catch (err) {
        console.warn(`[Gemini API] Model ${model} returned error:`, err.response?.data?.error?.message || err.message);
      }
    }

    return null;
  }

  /**
   * OpenAI API implementation (gpt-4o-mini)
   */
  static async callOpenAI(userQuery, systemPrompt, apiKey, history = []) {
    const endpoint = 'https://api.openai.com/v1/chat/completions';

    const messages = [
      { role: 'system', content: systemPrompt }
    ];

    for (const h of history.slice(-4)) {
      messages.push({
        role: h.sender === 'user' ? 'user' : 'assistant',
        content: h.message
      });
    }

    messages.push({
      role: 'user',
      content: userQuery
    });

    const payload = {
      model: 'gpt-4o-mini',
      messages: messages,
      temperature: 0.2,
      max_tokens: 500
    };

    const res = await axios.post(endpoint, payload, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      timeout: 10000
    });

    const reply = res.data?.choices?.[0]?.message?.content;
    return reply ? reply.trim() : null;
  }
}

module.exports = AIService;
