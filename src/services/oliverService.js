const path = require('path');
const axios = require('axios');
const cheerio = require('cheerio');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const AdmZip = require('adm-zip');
const db = require('../database/db');
const config = require('../config/config');

const STOP_WORDS = new Set([
  'the', 'is', 'in', 'at', 'of', 'and', 'a', 'an', 'to', 'for', 'on', 'with', 'by',
  'from', 'or', 'as', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could',
  'may', 'might', 'must', 'this', 'that', 'these', 'those', 'it', 'its', 'they',
  'them', 'their', 'we', 'our', 'you', 'your', 'i', 'me', 'my', 'what', 'which',
  'who', 'whom', 'where', 'when', 'why', 'how', 'all', 'any', 'both', 'each',
  'kya', 'hai', 'hain', 'ke', 'ka', 'ki', 'ko', 'me', 'mein', 'se', 'aur', 'par',
  'bhi', 'nahi', 'kar', 'karo', 'karke', 'batao', 'please', 'sir', 'madam'
]);

const DEFAULT_ALGORITHM_CONFIG = {
  aiName: 'Oliver',
  chunkSize: 900,
  chunkOverlap: 150,
  topK: 6,
  bm25Weight: 1.6,
  exactPhraseBoost: 3.5,
  trainingPairBoost: 5.0,
  documentBoost: 1.6,
  websiteBoost: 1.4,
  temperature: 0.1,
  strictGroundedOnly: true,
  customSystemInstructions: `You are Oliver, the official trained AI Construction, Engineering & Real Estate Specialist for Nyati Group.
You analyze Nyati Group's construction books, technical specifications, project brochures (PDF, Word, PPT), and official Nyati website portals stored in MongoDB.
Always answer politely, accurately, and concisely. Never invent or guess facts, prices, carpet areas, or policies outside the verified training data.`,
  trainingEpochs: 0,
  lastTrainedAt: null,
  totalChunks: 0,
  vocabularySize: 0,
  readinessScore: 0
};

const DEFAULT_TOKEN_POLICY = {
  tokenLimit: 100000,
  usedTokens: 0,
  promptTokens: 0,
  outputTokens: 0,
  shiftThresholdPercent: 60,
  autoShiftEnabled: true,
  primaryModel: 'gemini-3.5-flash',
  economyModel: 'gemini-3.5-flash-lite',
  economyMaxOutputTokens: 320,
  normalMaxOutputTokens: 800,
  lastModelUsed: 'gemini-3.5-flash',
  isShifted: false,
  totalCalls: 0,
  lastUpdatedAt: null
};

class OliverService {
  /**
   * Retrieve Gemini Token Budget & 60% Auto-Shift Policy from MongoDB
   */
  static getTokenPolicy() {
    const saved = db.getSetting('oliver_token_policy');
    let merged = { ...DEFAULT_TOKEN_POLICY };
    if (saved) {
      try {
        const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
        merged = { ...DEFAULT_TOKEN_POLICY, ...parsed };
      } catch (e) {}
    }
    const usagePercent = merged.tokenLimit > 0
      ? Math.min(100, Number(((merged.usedTokens / merged.tokenLimit) * 100).toFixed(1)))
      : 0;
    const isShifted = Boolean(merged.autoShiftEnabled && usagePercent >= merged.shiftThresholdPercent);
    return {
      ...merged,
      usagePercent,
      isShifted,
      activeTargetModel: isShifted ? merged.economyModel : merged.primaryModel
    };
  }

  /**
   * Update Token Policy / Reset Counter in MongoDB
   */
  static saveTokenPolicy(updates = {}) {
    const current = this.getTokenPolicy();
    const merged = {
      ...current,
      ...updates,
      tokenLimit: Math.max(1000, Number(updates.tokenLimit ?? current.tokenLimit)),
      shiftThresholdPercent: Math.max(10, Math.min(95, Number(updates.shiftThresholdPercent ?? current.shiftThresholdPercent))),
      autoShiftEnabled: updates.autoShiftEnabled !== undefined ? Boolean(updates.autoShiftEnabled) : current.autoShiftEnabled,
      usedTokens: updates.resetUsage ? 0 : Math.max(0, Number(updates.usedTokens ?? current.usedTokens)),
      promptTokens: updates.resetUsage ? 0 : Math.max(0, Number(updates.promptTokens ?? current.promptTokens)),
      outputTokens: updates.resetUsage ? 0 : Math.max(0, Number(updates.outputTokens ?? current.outputTokens)),
      totalCalls: updates.resetUsage ? 0 : Math.max(0, Number(updates.totalCalls ?? current.totalCalls)),
      lastUpdatedAt: new Date().toISOString()
    };
    delete merged.usagePercent;
    delete merged.activeTargetModel;
    db.setSetting('oliver_token_policy', JSON.stringify(merged));
    return this.getTokenPolicy();
  }

  /**
   * Record token usage after a Gemini API call
   */
  static recordTokenUsage(promptTokens = 0, outputTokens = 0, totalTokens = 0, modelUsed = '') {
    const current = this.getTokenPolicy();
    const addedTotal = totalTokens || (promptTokens + outputTokens);
    return this.saveTokenPolicy({
      usedTokens: (current.usedTokens || 0) + addedTotal,
      promptTokens: (current.promptTokens || 0) + promptTokens,
      outputTokens: (current.outputTokens || 0) + outputTokens,
      totalCalls: (current.totalCalls || 0) + 1,
      lastModelUsed: modelUsed || current.lastModelUsed
    });
  }
  /**
   * Retrieve Oliver Algorithm Config from MongoDB (with safe defaults)
   */
  static getAlgorithmConfig() {
    const saved = db.getSetting('oliver_algorithm_config');
    if (saved) {
      try {
        const parsed = typeof saved === 'string' ? JSON.parse(saved) : saved;
        return { ...DEFAULT_ALGORITHM_CONFIG, ...parsed };
      } catch (e) {
        console.warn('[Oliver Config] Failed to parse saved config:', e.message);
      }
    }
    return { ...DEFAULT_ALGORITHM_CONFIG };
  }

  /**
   * Save Algorithm Config into MongoDB
   */
  static saveAlgorithmConfig(updates) {
    const current = this.getAlgorithmConfig();
    const merged = {
      ...current,
      ...updates,
      aiName: updates.aiName ? String(updates.aiName).trim() : current.aiName,
      chunkSize: Math.max(300, Math.min(3000, Number(updates.chunkSize ?? current.chunkSize))),
      chunkOverlap: Math.max(0, Math.min(600, Number(updates.chunkOverlap ?? current.chunkOverlap))),
      topK: Math.max(2, Math.min(15, Number(updates.topK ?? current.topK))),
      bm25Weight: Math.max(0.1, Math.min(5, Number(updates.bm25Weight ?? current.bm25Weight))),
      exactPhraseBoost: Math.max(0, Math.min(10, Number(updates.exactPhraseBoost ?? current.exactPhraseBoost))),
      trainingPairBoost: Math.max(0, Math.min(10, Number(updates.trainingPairBoost ?? current.trainingPairBoost))),
      documentBoost: Math.max(0.1, Math.min(5, Number(updates.documentBoost ?? current.documentBoost))),
      websiteBoost: Math.max(0.1, Math.min(5, Number(updates.websiteBoost ?? current.websiteBoost))),
      temperature: Math.max(0, Math.min(1, Number(updates.temperature ?? current.temperature))),
      strictGroundedOnly: updates.strictGroundedOnly !== undefined ? Boolean(updates.strictGroundedOnly) : current.strictGroundedOnly
    };

    db.setSetting('oliver_algorithm_config', JSON.stringify(merged));
    return merged;
  }

  /**
   * Tokenize text for Custom BM25 & Inverted Index
   */
  static tokenize(text) {
    if (!text) return [];
    const cleaned = String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\.\-\s]/g, ' ');
    const rawTokens = cleaned.split(/\s+/).filter(t => t.length >= 2 && !STOP_WORDS.has(t));
    return rawTokens;
  }

  /**
   * Semantic Sliding-Window Chunker
   */
  static chunkText(text, chunkSize = 900, chunkOverlap = 150) {
    if (!text || !text.trim()) return [];
    const normalized = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (normalized.length <= chunkSize) return [normalized];

    const chunks = [];
    let start = 0;

    while (start < normalized.length) {
      let end = Math.min(start + chunkSize, normalized.length);

      // Try to snap to natural paragraph or sentence boundary
      if (end < normalized.length) {
        const windowSlice = normalized.slice(start, end);
        const lastPara = windowSlice.lastIndexOf('\n\n');
        const lastNewline = windowSlice.lastIndexOf('\n');
        const lastPeriod = windowSlice.lastIndexOf('. ');
        const boundary = Math.max(lastPara, lastNewline, lastPeriod);

        if (boundary > chunkSize * 0.45) {
          end = start + boundary + 1;
        }
      }

      const chunk = normalized.slice(start, end).trim();
      if (chunk.length > 20) {
        chunks.push(chunk);
      }

      if (end >= normalized.length) break;
      start = Math.max(start + 100, end - chunkOverlap);
    }

    return chunks;
  }

  /**
   * Multi-format Document Extractor (PDF, DOCX, PPTX, DOC, PPT, TXT)
   */
  static async extractTextFromBuffer(buffer, originalName) {
    const ext = path.extname(originalName).toLowerCase();
    try {
      if (ext === '.pdf') {
        const data = await pdfParse(buffer);
        return (data.text || '').trim();
      }

      if (ext === '.docx') {
        const result = await mammoth.extractRawText({ buffer });
        return (result.value || '').trim();
      }

      if (ext === '.pptx') {
        // Parse slide XMLs cleanly inside PPTX zip archive
        const zip = new AdmZip(buffer);
        const slideEntries = zip
          .getEntries()
          .filter(e => /^ppt\/slides\/slide\d+\.xml$/i.test(e.entryName))
          .sort((a, b) => {
            const numA = parseInt(a.entryName.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
            const numB = parseInt(b.entryName.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
            return numA - numB;
          });

        const slideTexts = [];
        for (const entry of slideEntries) {
          const xml = entry.getData().toString('utf8');
          const matches = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map(m =>
            m[1]
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
          );
          const slideNum = entry.entryName.match(/slide(\d+)\.xml/i)?.[1] || '?';
          if (matches.length > 0) {
            slideTexts.push(`[Slide ${slideNum}]\n${matches.join(' ')}`);
          }
        }
        const combined = slideTexts.join('\n\n').trim();
        if (combined.length > 0) return combined;
      }

      if (ext === '.txt' || ext === '.md' || ext === '.csv' || ext === '.json') {
        return buffer.toString('utf8').trim();
      }

      if (ext === '.doc' || ext === '.ppt') {
        const rawAscii = buffer.toString('latin1');
        const matches = rawAscii.match(/[\x20-\x7E]{5,}/g);
        if (matches && matches.length > 0) {
          return matches.join(' ').replace(/\s+/g, ' ').substring(0, 35000);
        }
      }

      if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
        return `Visual Brochure / Construction Blueprint Image: ${originalName}`;
      }
    } catch (err) {
      console.warn(`[Oliver Extractor] Failed parsing ${originalName}:`, err.message);
    }
    return `Uploaded Document: ${originalName}`;
  }

  /**
   * Nyati Website & Portal Crawler
   * Fetches and parses webpage text cleanly using Cheerio & saves to MongoDB
   */
  static async crawlAndIndexWebsite({ url, category = 'Nyati Website Portal', manualTitle = '', manualText = '' }) {
    let cleanUrl = String(url || '').trim();
    if (!cleanUrl && !manualText) {
      throw new Error('Website URL or portal content is required');
    }

    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = 'https://' + cleanUrl;
    }

    let domain = 'nyati-portal';
    try {
      if (cleanUrl) domain = new URL(cleanUrl).hostname;
    } catch (e) {}

    let extractedTitle = manualTitle || cleanUrl || 'Nyati Portal Knowledge';
    let extractedText = manualText ? manualText.trim() : '';
    let status = 'Indexed';

    if (cleanUrl && !extractedText) {
      try {
        const response = await axios.get(cleanUrl, {
          timeout: 12000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
          },
          maxRedirects: 5
        });

        const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
        const $ = cheerio.load(html);

        // Extract title & meta description before stripping
        const pageTitle = $('title').text().trim();
        const metaDesc = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';
        if (pageTitle && !manualTitle) extractedTitle = pageTitle;

        // Remove non-content elements
        $('script, style, noscript, svg, iframe, link, meta').remove();

        const blocks = [];
        if (pageTitle) blocks.push(`PAGE TITLE: ${pageTitle}`);
        if (metaDesc) blocks.push(`SUMMARY: ${metaDesc.trim()}`);

        $('h1, h2, h3, h4, p, li, td, th, article, section').each((_, el) => {
          // Only pick leaf-ish text blocks to avoid excessive duplication
          const tagName = el.tagName?.toLowerCase();
          if (tagName === 'section' || tagName === 'article') return;
          const text = $(el).text().replace(/\s+/g, ' ').trim();
          if (text.length >= 15 && !blocks.includes(text)) {
            if (tagName.startsWith('h')) {
              blocks.push(`\n## ${text}`);
            } else {
              blocks.push(text);
            }
          }
        });

        extractedText = blocks.join('\n').trim();

        // Fallback to body text if structured blocks were minimal
        if (extractedText.length < 100) {
          extractedText = $('body').text().replace(/\s+/g, ' ').trim();
        }
      } catch (fetchErr) {
        console.warn(`[Oliver Crawler] Live HTTP fetch failed for ${cleanUrl}:`, fetchErr.message);
        throw new Error(`Could not fetch ${cleanUrl} (${fetchErr.message}). You can paste the website page text directly using Manual Portal Import.`);
      }
    }

    if (!extractedText || extractedText.length < 20) {
      throw new Error('No readable text content found on that webpage.');
    }

    const wordCount = extractedText.split(/\s+/).filter(Boolean).length;
    const savedSite = await db.upsertOliverWebsite({
      url: cleanUrl || `portal://manual/${Date.now()}`,
      title: extractedTitle,
      domain,
      category,
      extracted_text: extractedText,
      word_count: wordCount,
      status
    });

    // Re-train Oliver corpus index automatically
    const trainReport = await this.trainOliverModel();

    return { website: savedSite, trainReport };
  }

  /**
   * CUSTOM OLIVER TRAINING ALGORITHM
   * Builds semantic chunks, computes BM25/TF-IDF vocabulary, indexes training data & calculates readiness score
   */
  static async trainOliverModel() {
    const startTime = Date.now();
    const cfg = this.getAlgorithmConfig();
    const now = new Date().toISOString();

    const oliverDocs = db.getAllOliverDocuments().filter(d => d.is_active !== 0);
    const oliverWebsites = db.getAllOliverWebsites().filter(w => w.is_active !== 0);
    const projectDocs = db.getAllProjectDocuments();
    const kbDocs = db.getAllKnowledgeBase();
    const projects = db.getAllProjects();
    const trainingPairs = db.getAllOliverTrainingExamples().filter(t => t.is_active !== 0);

    const allChunks = [];
    const vocabularySet = new Set();

    // Helper to chunk & push any source
    const indexSource = (sourceId, sourceType, sourceTitle, category, projectId, rawText) => {
      if (!rawText || !rawText.trim()) return 0;
      const chunks = this.chunkText(rawText, cfg.chunkSize, cfg.chunkOverlap);
      chunks.forEach((content, idx) => {
        const tokens = this.tokenize(content);
        tokens.forEach(t => vocabularySet.add(t));
        allChunks.push({
          id: `chk-${sourceId}-${idx}`,
          source_id: sourceId,
          source_type: sourceType,
          source_title: sourceTitle,
          category: category || sourceType,
          project_id: projectId || 'general',
          chunk_index: idx,
          content,
          tokens,
          char_count: content.length,
          created_at: now
        });
      });
      return chunks.length;
    };

    // 1. Index Oliver Uploaded Books, Brochures, PDFs, Word, PPTs
    for (const doc of oliverDocs) {
      const count = indexSource(doc.id, 'document', doc.title || doc.original_name, doc.category, doc.project_id, doc.extracted_text);
      if (doc.chunk_count !== count) {
        await db.updateOliverDocumentMeta(doc.id, { chunk_count: count });
      }
    }

    // 2. Index Crawled Nyati Websites & Portals
    for (const site of oliverWebsites) {
      const count = indexSource(site.id, 'website', site.title || site.url, site.category, 'general', site.extracted_text);
      if (site.chunk_count !== count) {
        await db.upsertOliverWebsite({ ...site, chunk_count: count });
      }
    }

    // 3. Index Project Documents (Brochures already in Project RAG)
    for (const pDoc of projectDocs) {
      indexSource(pDoc.id, 'project_doc', `${pDoc.project_name} - ${pDoc.original_name}`, 'Project Brochure', pDoc.project_id, pDoc.extracted_text);
    }

    // 4. Index Structured Projects
    for (const p of projects) {
      const milestoneStr = Array.isArray(p.milestones) ? p.milestones.map(m => `${m.title}: ${m.status} (${m.date})`).join('; ') : '';
      const text = `Project Name: ${p.name} (${p.code})\nCategory: ${p.category}\nLocation: ${p.location}\nProgress: ${p.progress}%\nStatus: ${p.status}\nHandover Date: ${p.handover_date}\nMahaRERA: ${p.rera_number}\nBudget: ${p.budget}\nDescription: ${p.description}\nMilestones: ${milestoneStr}`;
      indexSource(p.id, 'project', p.name, p.category, p.id, text);
    }

    // 5. Index General Knowledge Base FAQs
    for (const kb of kbDocs) {
      indexSource(kb.id, 'kb', kb.title, kb.category, 'general', `${kb.title}\nTags: ${kb.tags}\n${kb.content}`);
    }

    // 6. Index Context items from Data -> Algorithm (Sales/Human) & Technical
    const dataContextItems = db.getAllOliverDataItems().filter(i => i.is_active !== 0 && i.item_type === 'context');
    for (const dItem of dataContextItems) {
      indexSource(dItem.id, `data_${dItem.section}`, dItem.title, `Data:${dItem.section}`, 'general', dItem.content);
    }

    // Persist rebuilt chunk index in MongoDB
    await db.replaceAllOliverChunks(allChunks);

    // Compute Readiness Score (0 - 100)
    const docScore = Math.min(35, oliverDocs.length * 10);
    const webScore = Math.min(25, oliverWebsites.length * 12);
    const pairScore = Math.min(25, trainingPairs.length * 5);
    const baseScore = allChunks.length > 0 ? 15 : 0;
    const readinessScore = Math.min(100, docScore + webScore + pairScore + baseScore);

    const nextEpoch = (cfg.trainingEpochs || 0) + 1;
    const durationMs = Date.now() - startTime;

    const updatedConfig = this.saveAlgorithmConfig({
      trainingEpochs: nextEpoch,
      lastTrainedAt: now,
      totalChunks: allChunks.length,
      vocabularySize: vocabularySet.size,
      readinessScore
    });

    console.log(`[Oliver Trainer] Epoch #${nextEpoch} complete in ${durationMs}ms: ${allChunks.length} chunks, ${vocabularySet.size} unique tokens, Readiness: ${readinessScore}%`);

    return {
      success: true,
      epoch: nextEpoch,
      durationMs,
      totalChunks: allChunks.length,
      vocabularySize: vocabularySet.size,
      totalDocuments: oliverDocs.length,
      totalWebsites: oliverWebsites.length,
      totalTrainingPairs: trainingPairs.length,
      readinessScore,
      config: updatedConfig
    };
  }

  /**
   * CUSTOM HYBRID BM25 + PHRASE + SOURCE-WEIGHTED RETRIEVAL ALGORITHM
   */
  static retrieveRankedContext(query, activeProjectId = null) {
    const cfg = this.getAlgorithmConfig();
    const chunks = db.getAllOliverChunks();
    const trainingPairs = db.getAllOliverTrainingExamples().filter(t => t.is_active !== 0);

    const queryLower = String(query || '').toLowerCase().trim();
    const queryTokens = this.tokenize(queryLower);

    // Gather Priority Boost Keywords from active Data -> Algorithm (Sales/Human) & Technical instructions
    const activeDataItems = db.getAllOliverDataItems().filter(i => i.is_active !== 0);
    const salesPriorityTerms = new Set();
    for (const item of activeDataItems) {
      if (item.priority_keywords) {
        item.priority_keywords.split(/[,\s]+/).map(k => k.trim().toLowerCase()).filter(k => k.length >= 3).forEach(k => salesPriorityTerms.add(k));
      }
    }

    // 1. Score Supervised Training Pairs (Instruction / Few-Shot Learning)
    const matchedTrainingPairs = [];
    for (const pair of trainingPairs) {
      const qLower = pair.question.toLowerCase();
      const qTokens = this.tokenize(qLower);
      let score = 0;

      if (qLower === queryLower) score += 50;
      else if (qLower.includes(queryLower) || queryLower.includes(qLower)) score += 20;

      for (const qt of queryTokens) {
        if (qTokens.includes(qt)) score += 4;
        if (pair.ideal_answer.toLowerCase().includes(qt)) score += 1.5;
      }

      if (score > 0) {
        matchedTrainingPairs.push({
          ...pair,
          matchScore: Number((score * (pair.priority_weight || 5) * 0.2 * cfg.trainingPairBoost).toFixed(2))
        });
      }
    }
    matchedTrainingPairs.sort((a, b) => b.matchScore - a.matchScore);

    // 2. Compute BM25 across Oliver Chunks
    const N = chunks.length || 1;
    const avgDocLen = chunks.reduce((sum, c) => sum + (c.tokens?.length || 1), 0) / N;
    const k1 = 1.5;
    const b = 0.75;

    // Document frequency for each query token
    const dfMap = new Map();
    for (const qt of queryTokens) {
      let df = 0;
      for (const chunk of chunks) {
        if (chunk.tokens && chunk.tokens.includes(qt)) df++;
      }
      dfMap.set(qt, df);
    }

    const scoredChunks = [];
    for (const chunk of chunks) {
      const tokens = chunk.tokens || [];
      const docLen = tokens.length || 1;
      const contentLower = (chunk.content || '').toLowerCase();
      const titleLower = (chunk.source_title || '').toLowerCase();

      // Calculate TF map for chunk
      const tfMap = new Map();
      for (const t of tokens) {
        tfMap.set(t, (tfMap.get(t) || 0) + 1);
      }

      let bm25Score = 0;
      for (const qt of queryTokens) {
        const tf = tfMap.get(qt) || 0;
        if (tf === 0) continue;
        const df = dfMap.get(qt) || 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const numerator = tf * (k1 + 1);
        const denominator = tf + k1 * (1 - b + b * (docLen / avgDocLen));
        bm25Score += idf * (numerator / denominator);
      }

      let finalScore = bm25Score * cfg.bm25Weight;

      // Exact phrase boost
      if (queryLower.length >= 4 && contentLower.includes(queryLower)) {
        finalScore += cfg.exactPhraseBoost * 2.5;
      }

      // Title match boost
      for (const qt of queryTokens) {
        if (titleLower.includes(qt)) {
          finalScore += cfg.exactPhraseBoost * 0.8;
        }
      }

      // Active Project match boost
      if (activeProjectId && chunk.project_id === activeProjectId) {
        finalScore += 4.5;
      }

      // Source priority weighting
      if (chunk.source_type === 'document') finalScore *= cfg.documentBoost;
      else if (chunk.source_type === 'website') finalScore *= cfg.websiteBoost;
      else if (chunk.source_type === 'project_doc') finalScore *= cfg.documentBoost;
      else if (String(chunk.source_type).startsWith('data_')) finalScore *= 1.8;

      // Priority keyword boost from Data -> Algorithm -> Sales / Human / Technical rules
      let matchesSalesPriority = false;
      for (const pTerm of salesPriorityTerms) {
        if (titleLower.includes(pTerm) || contentLower.includes(pTerm)) {
          finalScore += 8.0;
          matchesSalesPriority = true;
        }
      }

      if (finalScore > 0 || matchesSalesPriority || (activeProjectId && chunk.project_id === activeProjectId)) {
        scoredChunks.push({
          ...chunk,
          score: Number(finalScore.toFixed(2))
        });
      }
    }

    scoredChunks.sort((a, b) => b.score - a.score);
    const topChunks = scoredChunks.slice(0, cfg.topK);

    return {
      topChunks,
      matchedTrainingPairs: matchedTrainingPairs.slice(0, 4),
      totalChunksEvaluated: chunks.length,
      queryTokens
    };
  }

  /**
   * Call Gemini AI as OLIVER strictly grounded on our MongoDB Trained Knowledge Base
   */
  static async askOliver(query, options = {}) {
    const {
      history = [],
      activeProjectId = null,
      channel = 'admin_studio' // 'admin_studio' | 'whatsapp'
    } = options;

    const cfg = this.getAlgorithmConfig();

    // Ensure corpus is indexed if chunks are empty yet sources exist, or if new docs were uploaded since last train
    const existingChunks = db.getAllOliverChunks();
    const totalSourcesCount =
      db.getAllOliverDocuments().length +
      db.getAllOliverWebsites().length +
      db.getAllProjectDocuments().length +
      db.getAllKnowledgeBase().length;

    if (existingChunks.length === 0 && totalSourcesCount > 0) {
      await this.trainOliverModel();
    }

    let retrieval = this.retrieveRankedContext(query, activeProjectId);
    // If new brochures/PDFs/KB items were uploaded after last training, re-index once and retry retrieval
    if (retrieval.topChunks.length === 0 && totalSourcesCount > 0) {
      const sourceIdsInChunks = new Set(existingChunks.map(c => c.source_id));
      const allSourceIds = [
        ...db.getAllOliverDocuments().map(d => d.id),
        ...db.getAllProjectDocuments().map(d => d.id),
        ...db.getAllKnowledgeBase().map(d => d.id)
      ];
      if (allSourceIds.some(id => !sourceIdsInChunks.has(id))) {
        await this.trainOliverModel();
        retrieval = this.retrieveRankedContext(query, activeProjectId);
      }
    }
    const { topChunks, matchedTrainingPairs, totalChunksEvaluated, queryTokens } = retrieval;

    // Load active Data -> Algorithm (Sales, Human) & Technical prompts and context from MongoDB
    const allDataItems = db.getAllOliverDataItems().filter(i => i.is_active !== 0);
    const formatDataBlock = (secName, label) => {
      const items = allDataItems.filter(i => i.section === secName);
      if (items.length === 0) return '';
      const instructions = items.filter(i => i.item_type === 'instruction');
      const contexts = items.filter(i => i.item_type === 'context');
      let str = '';
      if (instructions.length > 0) {
        str += `=== ${label} INSTRUCTIONS (FOLLOW STRICTLY) ===\n` +
          instructions.map((ins, i) => `${i + 1}. [${ins.title}]${ins.priority_keywords ? ` (Priority Focus: ${ins.priority_keywords})` : ''}: ${ins.content}`).join('\n') + '\n\n';
      }
      if (contexts.length > 0) {
        str += `=== ${label} ATTACHED CONTEXT ===\n` +
          contexts.map(ctx => `[Context: ${ctx.title}]\n${ctx.content.substring(0, 2000)}`).join('\n\n') + '\n\n';
      }
      return str;
    };

    const salesDataBlock = formatDataBlock('sales', 'DATA > ALGORITHM > SALES');
    const humanDataBlock = formatDataBlock('human', 'DATA > ALGORITHM > HUMAN');
    const technicalDataBlock = formatDataBlock('technical', 'DATA > TECHNICAL');

    // Build grounded knowledge context block
    let trainingContext = '';
    if (matchedTrainingPairs.length > 0) {
      trainingContext = `=== SUPERVISED TRAINING RULES & IDEAL ANSWERS (HIGHEST PRIORITY) ===\n` +
        matchedTrainingPairs.map((tp, idx) =>
          `[Trained Rule ${idx + 1} | Weight: ${tp.matchScore}]\nSample Question: ${tp.question}\nTrained Answer Style/Fact: ${tp.ideal_answer}`
        ).join('\n\n') + '\n\n';
    }

    let chunksContext = '';
    if (topChunks.length > 0) {
      chunksContext = `=== INDEXED CONSTRUCTION BOOKS, BROCHURES, PORTAL WEBSITES & PROJECT SPECS ===\n` +
        topChunks.map((ch, idx) =>
          `[Source ${idx + 1} | Type: ${ch.source_type.toUpperCase()} | Title: ${ch.source_title} | Algo Score: ${ch.score}]\n${ch.content}`
        ).join('\n\n---\n\n');
    }

    const hasGroundedKnowledge = trainingContext.length > 0 || chunksContext.length > 0;

    const systemPrompt = `${cfg.customSystemInstructions}

YOUR NAME & IDENTITY:
- Your name is *${cfg.aiName}* (Oliver — Nyati Group's AI Construction & Real Estate Specialist).
- If anyone asks who you are or your name, proudly introduce yourself as *Oliver*, Nyati Group's trained AI assistant.

CRITICAL STRICT GROUNDING RULES (MANDATORY):
1. ${cfg.strictGroundedOnly
  ? 'STRICT DATA-ONLY MODE IS ON: Answer STRICTLY and EXCLUSIVELY based on the verified sources provided below (uploaded construction books, project brochures, PDFs, Word, PPT slides, indexed Nyati websites, and supervised training examples).'
  : 'Prioritize the verified sources provided below for all Nyati specifications.'}
2. NEVER hallucinate, guess, or fabricate flat prices, carpet areas, RERA numbers, construction dates, or engineering standards that are not present in the sources below.
3. If the requested information is NOT present in the provided sources below, clearly and politely reply:
   "I am Oliver, Nyati Group's AI assistant. I could not find that specific detail in our currently uploaded books, brochures, or Nyati website records. Would you like me to connect you with a Nyati specialist or schedule a site visit?"
4. Response Format:
   - ${channel === 'whatsapp'
      ? 'Keep the response WhatsApp-friendly, well-structured, concise (under 170 words), using *bold* highlights, bullet points (•), and helpful emojis (🏗️, 📐, 💰, 📖, 🌐).'
      : 'Provide a clear, accurate, comprehensive answer citing which uploaded book, brochure, or website page the detail comes from. Use clean formatting and bullet points.'}
   - Match the user's language: if they ask in Hindi or Hinglish, reply warmly in natural Hinglish; if in English, reply in crisp English.
5. Company Support Contact: ${config.company.phone} | ${config.company.email}

${salesDataBlock}${humanDataBlock}${technicalDataBlock}${trainingContext}${chunksContext || '=== NO MATCHING INDEXED DOCUMENTS OR WEBSITE SOURCES FOUND ==='}`;

    const geminiKey = config.ai.geminiApiKey || db.getSetting('gemini_api_key');

    let replyText = null;
    let modelUsed = 'local_oliver_bm25';

    if (geminiKey) {
      const modelsToTry = [
        'gemini-3.5-flash-lite',
        'gemini-3.5-flash',
        'gemini-3.1-flash-lite',
        'gemini-3-flash-preview',
        'gemini-flash-lite-latest',
        'gemini-flash-latest'
      ];

      const contents = [];
      for (const h of history.slice(-6)) {
        contents.push({
          role: (h.role === 'admin' || h.sender === 'user') ? 'user' : 'model',
          parts: [{ text: h.message }]
        });
      }
      contents.push({ role: 'user', parts: [{ text: query }] });

      const payload = {
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: cfg.temperature,
          maxOutputTokens: channel === 'whatsapp' ? 550 : 900
        }
      };

      for (const model of modelsToTry) {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
          const res = await axios.post(endpoint, payload, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 12000
          });
          const candidate = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (candidate && candidate.trim()) {
            replyText = candidate.trim();
            modelUsed = model;
            break;
          }
        } catch (err) {
          console.warn(`[Oliver Gemini] Model ${model} error:`, err.response?.data?.error?.message || err.message);
        }
      }
    }

    // Safe local fallback if Gemini API unreachable or key missing
    if (!replyText) {
      if (matchedTrainingPairs.length > 0) {
        replyText = matchedTrainingPairs[0].ideal_answer;
      } else if (topChunks.length > 0) {
        const best = topChunks[0];
        replyText = `🤖 *Oliver (Offline Knowledge Match from "${best.source_title}"):*\n\n${best.content.substring(0, 600)}${best.content.length > 600 ? '...' : ''}`;
      } else {
        replyText = channel === 'whatsapp'
          ? `Hello! I am *Oliver*, Nyati Group's AI assistant. I could not find that specific detail in our uploaded project brochures or documents right now. Please choose one of the options below or ask another question!`
          : `Hello! I am *Oliver*, Nyati Group's trained AI assistant. I could not find that specific detail in our currently uploaded books, brochures, or indexed Nyati website records. Please upload the relevant book/document or index the website page so I can learn it!`;
      }
    }

    // Format clean citations for UI inspection
    const citations = topChunks.map(c => ({
      sourceId: c.source_id,
      sourceType: c.source_type,
      title: c.source_title,
      category: c.category,
      score: c.score,
      excerpt: c.content.substring(0, 180) + (c.content.length > 180 ? '...' : '')
    }));

    return {
      reply: replyText,
      aiName: cfg.aiName,
      provider: modelUsed === 'local_oliver_bm25' ? 'oliver_local_bm25' : 'gemini_oliver',
      modelUsed,
      citations,
      matchedTrainingPairs: matchedTrainingPairs.map(tp => ({
        id: tp.id,
        question: tp.question,
        matchScore: tp.matchScore
      })),
      algorithmMetrics: {
        chunksEvaluated: totalChunksEvaluated,
        chunksInjected: topChunks.length,
        queryTokens,
        hasGroundedKnowledge,
        strictMode: cfg.strictGroundedOnly,
        epoch: cfg.trainingEpochs
      }
    };
  }
}

module.exports = OliverService;
