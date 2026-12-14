const db = require('../database/db');

class RagService {
  /**
   * Retrieve relevant company, project, and uploaded document context based on user query
   * @param {string} query - User search query
   * @param {number} maxSnippets - Maximum context snippets to return
   * @param {string|null} activeProjectId - Active project ID for context scoping
   */
  static searchKnowledgeBase(query, maxSnippets = 5, activeProjectId = null) {
    if (!query) return [];

    const lowerQuery = query.toLowerCase();
    const tokens = lowerQuery.split(/\s+/).filter(t => t.length > 2);

    const kbDocs = db.getAllKnowledgeBase();
    const projects = db.getAllProjects();
    const projectDocs = db.getAllProjectDocuments(activeProjectId);

    const results = [];

    // 1. Search Uploaded Project Documents (PDF, DOCX, PPTX, Brochures) - Highest Priority
    for (const doc of projectDocs) {
      let score = 0;
      const originalLower = (doc.original_name || '').toLowerCase();
      const projNameLower = (doc.project_name || '').toLowerCase();
      const textLower = (doc.extracted_text || '').toLowerCase();

      // Bonus if matched to active project
      if (activeProjectId && doc.project_id === activeProjectId) {
        score += 25;
      }

      // Check query keywords against project name and filename
      if (projNameLower.includes(lowerQuery)) score += 20;
      if (originalLower.includes(lowerQuery)) score += 15;

      for (const token of tokens) {
        if (projNameLower.includes(token)) score += 8;
        if (originalLower.includes(token)) score += 6;
      }

      // Check real estate spec keywords (carpet area, price, rera, amenities, etc.)
      const specKeywords = [
        'carpet', 'area', 'sq.ft', 'sqft', 'bhk', 'price', 'pricing', 'cost', 
        'rate', 'rera', 'amenities', 'milestone', 'handover', 'possession', 
        'specification', 'floor', 'tower', 'payment', 'booking', 'deposit'
      ];
      for (const kw of specKeywords) {
        if (lowerQuery.includes(kw) && textLower.includes(kw)) {
          score += 10;
        }
      }

      // Token match inside extracted text
      for (const token of tokens) {
        if (textLower.includes(token)) score += 3;
      }

      if (score > 0 || (activeProjectId && doc.project_id === activeProjectId)) {
        // Extract relevant text snippet
        let snippet = doc.extracted_text || '';
        if (snippet.length > 2500) {
          snippet = snippet.substring(0, 2500) + '... [Document continued]';
        }

        results.push({
          type: 'project_document',
          title: `${doc.project_name} — ${doc.original_name}`,
          category: `Verified Project Document (${doc.file_type || 'PDF/Doc'})`,
          content: `Project Document: ${doc.original_name}
Target Project: ${doc.project_name} (ID: ${doc.project_id})
Extracted Content & Specifications:
${snippet}`,
          score: score + 15 // Priority boost for verified uploaded documents
        });
      }
    }

    // 2. Search Projects Table
    for (const p of projects) {
      let score = 0;
      const nameLower = p.name.toLowerCase();
      const codeLower = p.code.toLowerCase();
      const locLower = p.location.toLowerCase();
      const descLower = (p.description || '').toLowerCase();

      if (activeProjectId && p.id === activeProjectId) score += 20;

      if (nameLower.includes(lowerQuery) || codeLower.includes(lowerQuery)) score += 15;
      if (locLower.includes(lowerQuery)) score += 8;
      if (descLower.includes(lowerQuery)) score += 4;

      for (const token of tokens) {
        if (nameLower.includes(token)) score += 4;
        if (codeLower.includes(token)) score += 5;
        if (locLower.includes(token)) score += 2;
        if (descLower.includes(token)) score += 1;
      }

      if (lowerQuery.includes('status') || lowerQuery.includes('progress') || lowerQuery.includes('handover') || lowerQuery.includes('rera') || lowerQuery.includes('completion')) {
        if (nameLower.includes(lowerQuery) || tokens.some(t => nameLower.includes(t))) {
          score += 6;
        }
      }

      if (score > 0) {
        const milestonesText = p.milestones && p.milestones.length > 0 
          ? p.milestones.map(m => `- ${m.title}: ${m.status} (${m.date})`).join('\n')
          : 'None specified';

        results.push({
          type: 'project',
          title: p.name,
          category: `Project (${p.category})`,
          content: `Project: ${p.name} (${p.code})
Category: ${p.category}
Location: ${p.location}
Overall Progress: ${p.progress}%
Construction Status: ${p.status}
Expected Handover: ${p.handover_date}
RERA Number: ${p.rera_number}
Budget / Estimated Value: ${p.budget}
Description: ${p.description}
Key Milestones:
${milestonesText}`,
          score
        });
      }
    }

    // 3. Search Knowledge Base Articles
    for (const doc of kbDocs) {
      let score = 0;
      const titleLower = doc.title.toLowerCase();
      const contentLower = doc.content.toLowerCase();
      const tagsLower = (doc.tags || '').toLowerCase();

      if (titleLower.includes(lowerQuery)) score += 10;
      if (tagsLower.includes(lowerQuery)) score += 8;
      if (contentLower.includes(lowerQuery)) score += 5;

      for (const token of tokens) {
        if (titleLower.includes(token)) score += 3;
        if (tagsLower.includes(token)) score += 2;
        if (contentLower.includes(token)) score += 1;
      }

      if (score > 0) {
        results.push({
          type: 'knowledge',
          title: doc.title,
          category: doc.category,
          content: doc.content,
          score
        });
      }
    }

    // Sort by relevance score descending
    results.sort((a, b) => b.score - a.score);

    return results.slice(0, maxSnippets);
  }

  /**
   * Build RAG Context string for feeding into AI System Prompt
   * @param {string} query - User question
   * @param {string|null} activeProjectId - Active project context if known
   */
  static buildRagContext(query, activeProjectId = null) {
    const matched = this.searchKnowledgeBase(query, 4, activeProjectId);

    let contextBlocks = [];

    // If active project is known, ensure its uploaded documents are explicitly attached
    if (activeProjectId) {
      const activeDocs = db.getAllProjectDocuments(activeProjectId);
      if (activeDocs.length > 0) {
        const docSummaries = activeDocs.map(d => {
          let text = d.extracted_text || '';
          if (text.length > 3000) text = text.substring(0, 3000) + '...';
          return `[DOCUMENT: ${d.original_name} for ${d.project_name}]\n${text}`;
        }).join('\n\n');

        contextBlocks.push(`=== VERIFIED PROJECT DOCUMENTS FOR ACTIVE PROJECT (ID: ${activeProjectId}) ===\n${docSummaries}`);
      }
    }

    if (matched.length > 0) {
      const searchBlocks = matched.map((item, idx) => `[Source ${idx + 1}: ${item.title} (${item.category})]\n${item.content}`).join('\n\n---\n\n');
      contextBlocks.push(`=== RELEVANT KNOWLEDGE & SPECIFICATIONS ===\n${searchBlocks}`);
    }

    if (contextBlocks.length === 0) {
      const allProjects = db.getAllProjects();
      const summary = allProjects.map(p => `• ${p.name} (${p.location}): ${p.progress}% completed, Status: ${p.status}, Handover: ${p.handover_date}, RERA: ${p.rera_number}`).join('\n');
      return `Company: Nyati Group\nActive Projects Overview:\n${summary}`;
    }

    return contextBlocks.join('\n\n=========================================\n\n');
  }

  /**
   * Fast rule-based answer generator for instant offline response when no AI key is present
   */
  static generateOfflineAnswer(query, activeProjectId = null) {
    const matched = this.searchKnowledgeBase(query, 2, activeProjectId);
    if (matched.length > 0) {
      const top = matched[0];
      if (top.type === 'project_document') {
        // Extract key specification sentences
        const lines = top.content.split('\n').filter(l => l.trim().length > 0).slice(2, 8).join('\n');
        return `📄 *Verified Project Information:*\n\n${lines}\n\n_For complete brochure, floor plans, or site visits, reply *Site Visit* or ask our assistant._`;
      } else if (top.type === 'project') {
        return `🏗️ *${top.title}*\n\n${top.content}\n\nWould you like to schedule a site visit or download the project brochure? Reply *Brochure* or *Book Visit*.`;
      } else {
        return `📋 *${top.title}*\n\n${top.content}\n\nType *Menu* to see all options or ask another question!`;
      }
    }

    return `Thank you for your message! 🏗️\n\nI am the AI Real Estate & Construction Assistant for Nyati Group. You can ask me about:\n• Flat pricing, carpet areas & floor plans\n• Live construction progress & handover dates\n• RERA numbers & specifications\n• Site visit bookings and sales inquiries\n\nOr type *Menu* to see interactive options!`;
  }
}

module.exports = RagService;
