const seedProjects = [
  {
    id: 'proj-1',
    name: 'Nyati Elysia Luxury Towers',
    code: 'NYATI-ELY',
    category: 'Residential',
    location: 'Kharadi, Pune',
    progress: 78,
    status: 'Under Construction',
    total_units: 320,
    handover_date: 'December 2027',
    rera_number: 'P52100001345',
    budget: '₹450 Crores',
    description: 'Ultra-luxury 3 & 4 BHK sky residences with private sundecks, panoramic river views, olympic-size infinity pool, and integrated smart home systems.',
    milestones: JSON.stringify([
      { title: 'Foundation & Substructure', status: 'Completed', date: 'Jan 2025' },
      { title: 'RCC Structural Slab (Floor 45/52)', status: 'In Progress', date: 'Nov 2026' },
      { title: 'MEP (Mechanical, Electrical, Plumbing)', status: 'In Progress', date: 'Feb 2027' },
      { title: 'Façade Glazing & Finishing', status: 'Pending', date: 'Jul 2027' },
      { title: 'Handover & Occupancy Certificate', status: 'Pending', date: 'Dec 2027' }
    ]),
    brochure_url: 'https://example.com/brochures/nyati-elysia.pdf'
  },
  {
    id: 'proj-2',
    name: 'Nyati Emerald Greens Estate',
    code: 'NYATI-EME',
    category: 'Residential',
    location: 'Baner, Pune',
    progress: 92,
    status: 'Finishing Phase',
    total_units: 640,
    handover_date: 'June 2027',
    rera_number: 'P52100002981',
    budget: '₹310 Crores',
    description: 'Eco-friendly sustainable township featuring 1 & 2 BHK premium residences with 80% open landscaped gardens, clubhouse, solar power, and green building compliance.',
    milestones: JSON.stringify([
      { title: 'Structural RCC Framing', status: 'Completed', date: 'Mar 2026' },
      { title: 'Internal Plaster & Flooring', status: 'Completed', date: 'Sep 2026' },
      { title: 'External Paint & Landscaping', status: 'In Progress', date: 'Jan 2027' },
      { title: 'Fit-out Possession', status: 'Pending', date: 'Jun 2027' }
    ]),
    brochure_url: 'https://example.com/brochures/nyati-emerald.pdf'
  },
  {
    id: 'proj-3',
    name: 'Nyati Urban Infrastructure Corridor',
    code: 'NYATI-INFRA',
    category: 'Infrastructure',
    location: 'Pune Ring Road Corridor, Sector 18-45',
    progress: 64,
    status: 'Under Construction',
    total_units: 14,
    handover_date: 'March 2028',
    rera_number: 'INFRA-METRO-2024-09',
    budget: '₹1,850 Crores',
    description: '14.2 km elevated infrastructure corridor project executed under EPC model with real-time progress monitoring, structural health tracking, and 4D BIM scheduling.',
    milestones: JSON.stringify([
      { title: 'Piling & Pier Cap Erection', status: 'Completed', date: 'Aug 2026' },
      { title: 'U-Girder Launching & Track Bed', status: 'In Progress', date: 'Dec 2026' },
      { title: 'Station Box Superstructure', status: 'In Progress', date: 'May 2027' },
      { title: 'Signaling & Trial Runs', status: 'Pending', date: 'Nov 2027' },
      { title: 'Commercial Operations Date (COD)', status: 'Pending', date: 'Mar 2028' }
    ]),
    brochure_url: 'https://example.com/brochures/nyati-infra.pdf'
  },
  {
    id: 'proj-4',
    name: 'Nyati Tech Park One',
    code: 'NYATI-BIZ',
    category: 'Commercial',
    location: 'Yerwada, Pune',
    progress: 45,
    status: 'Under Construction',
    total_units: 85,
    handover_date: 'November 2028',
    rera_number: 'P52100004523',
    budget: '₹920 Crores',
    description: 'Grade-A LEED Platinum certified commercial office park with advanced IoT HVAC, contractor collaboration platform, and high-speed destination-control elevators.',
    milestones: JSON.stringify([
      { title: 'Excavation & Diaphragm Wall', status: 'Completed', date: 'Apr 2026' },
      { title: 'Basement 1-3 & Ground Slab', status: 'Completed', date: 'Oct 2026' },
      { title: 'Tower Core Structural Construction', status: 'In Progress', date: 'Jun 2027' },
      { title: 'Curtain Wall & Fitouts', status: 'Pending', date: 'Jan 2028' }
    ]),
    brochure_url: 'https://example.com/brochures/nyati-tech-park.pdf'
  }
];

const seedKnowledgeBase = [
  {
    id: 'kb-1',
    title: 'Company Overview & Track Record',
    category: 'About Us',
    tags: 'company, profile, history, experience, directors, credentials',
    content: `Nyati Group is a premier real estate, engineering, and infrastructure enterprise.
Over the last 25 years, we have delivered landmark residential towers, commercial IT hubs, and critical public infrastructure projects across India.
We leverage cutting-edge construction technology, 5D BIM modeling, and automated quality control protocols to deliver projects on time and within budget.
Accreditations: ISO 9001:2015 (Quality), ISO 14001:2015 (Environment), ISO 45001:2018 (Safety & Health), and IGBC Green Building Platinum Member.`
  },
  {
    id: 'kb-2',
    title: 'Construction Quality & Smart Execution',
    category: 'Services',
    tags: 'construction, quality, project management, tracking, reporting, bim, contractor portal',
    content: `Our engineering and execution platform provides real-time visibility across all phases of construction:
1. Daily Progress Reporting with site photos and GPS verification.
2. Milestone Tracking & Schedule Variance.
3. Quality Assurance & Quality Control (QA/QC) digitized snags and checklists.
4. Material Management, Inventory Inward/Outward, and automated Bill of Quantities (BOQ).
5. Vendor/Contractor Subcontract Management & Payment RA Bill certification.
Clients and flat buyers can track their unit's milestone-based construction progress directly through our portal or WhatsApp bot.`
  },
  {
    id: 'kb-3',
    title: 'Flat Booking & Payment Plans',
    category: 'Customer Sales',
    tags: 'booking, payment, price, loan, interest, installment, rera',
    content: `Booking Process:
1. Expression of Interest (EOI) with an initial token amount of ₹50,000 to ₹1,00,000.
2. Unit selection and allotment letter within 7 days upon 10% payment.
3. Registration of Agreement for Sale under RERA.
Payment Plans Available:
- Construction-Linked Plan (CLP): Payments tied to structural milestones (e.g. 10% on foundation, 10% on 10th slab, etc.).
- Special Subvention & Flexi Plans: 20:80 or 10:90 plans available with pre-approved banking partners (HDFC, SBI, ICICI, Axis Bank).
- All payments are accepted through official RERA Designated Escrow bank accounts via NEFT/RTGS/Cheque.`
  },
  {
    id: 'kb-4',
    title: 'Site Visit Booking & Office Addresses',
    category: 'Contact',
    tags: 'visit, timing, address, office, appointment, site inspection',
    content: `Site visits can be scheduled 7 days a week between 10:00 AM and 6:30 PM.
Complimentary chauffeur pick-up and drop is available for premium project visits.
Head Office: Nyati Unitree, Nagar Road, Yerwada, Pune, Maharashtra 411006.
Helpline: +91 98765 43210
Email: sales@nyatigroup.com / support@nyatigroup.com
To book a site visit instantly, reply 'Book Visit' with your preferred date and project name.`
  },
  {
    id: 'kb-5',
    title: 'Customer Grievance & Snag Redressal Policy',
    category: 'Support',
    tags: 'complaint, issue, query, defect, snag, maintenance, escalation, ticket',
    content: `We maintain a zero-tolerance policy for construction defects.
Our Support Resolution SLA:
- Critical / Urgent (Water leakage, electrical hazard): 4-8 hours response, resolution within 24 hours.
- General Maintenance & Snag List: Resolution within 3-5 business days.
- Billing / Payment queries: 2 business days.
Every grievance logged via WhatsApp receives a unique Ticket ID (e.g. #TKT-XXXX) and is tracked directly on the Customer Portal with SMS/WhatsApp updates.`
  }
];

const seedTickets = [
  {
    id: 'tkt-1',
    ticket_number: 'TKT-2026-1001',
    phone: '919876543210',
    customer_name: 'Rahul Sharma',
    project_id: 'proj-1',
    project_name: 'Nyati Elysia Luxury Towers',
    category: 'Construction Progress',
    priority: 'Medium',
    status: 'In Progress',
    subject: 'Request for 45th Floor Slab Completion Photo',
    description: 'Buyer Rahul Sharma requested verified progress photos of the Tower B 45th floor casting before releasing the next milestone installment.',
    resolution_notes: 'Site Engineer uploaded drone footage and QA slab test report to customer portal on 10th Nov.',
    created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    updated_at: new Date(Date.now() - 86400000 * 1).toISOString()
  },
  {
    id: 'tkt-2',
    ticket_number: 'TKT-2026-1002',
    phone: '919811223344',
    customer_name: 'Pooja Agarwal',
    project_id: 'proj-2',
    project_name: 'Nyati Emerald Greens Estate',
    category: 'Site Visit',
    priority: 'Low',
    status: 'Resolved',
    subject: 'Schedule 2 BHK sample flat inspection',
    description: 'Customer requested Sunday morning 11:30 AM visit with family.',
    resolution_notes: 'Relationship Manager Vikram assigned. Gate pass issued via WhatsApp.',
    created_at: new Date(Date.now() - 86400000 * 4).toISOString(),
    updated_at: new Date(Date.now() - 86400000 * 3).toISOString()
  },
  {
    id: 'tkt-3',
    ticket_number: 'TKT-2026-1003',
    phone: '919988776655',
    customer_name: 'Amitabh Sengupta',
    project_id: 'proj-1',
    project_name: 'Nyati Elysia Luxury Towers',
    category: 'Billing & Payments',
    priority: 'High',
    status: 'Open',
    subject: 'TDS certificate credit acknowledgment missing',
    description: 'Form 16B TDS of ₹1,45,000 was deducted and uploaded on TRACES but receipt not reflecting in account statement.',
    resolution_notes: 'Under review by Accounts Team.',
    created_at: new Date(Date.now() - 3600000 * 6).toISOString(),
    updated_at: new Date(Date.now() - 3600000 * 6).toISOString()
  }
];

const seedConversations = [
  {
    id: 'conv-1',
    phone: '919876543210',
    user_name: 'Rahul Sharma',
    message: 'Hi',
    sender: 'user',
    msg_type: 'text',
    timestamp: new Date(Date.now() - 7200000).toISOString()
  },
  {
    id: 'conv-2',
    phone: '919876543210',
    user_name: 'Rahul Sharma',
    message: 'Welcome to Nyati Group Real Estate & Infra! 🏗️\nHow can we assist you today?\n1. 🏢 Our Projects\n2. 📊 Project Status\n3. 🛠️ Services\n4. ℹ️ About Us\n5. 📞 Contact Us\n6. ✍️ Raise a Query',
    sender: 'bot',
    msg_type: 'interactive',
    timestamp: new Date(Date.now() - 7195000).toISOString()
  },
  {
    id: 'conv-3',
    phone: '919876543210',
    user_name: 'Rahul Sharma',
    message: 'Nyati Elysia project ka status aur handover date kya hai?',
    sender: 'user',
    msg_type: 'text',
    timestamp: new Date(Date.now() - 7100000).toISOString()
  },
  {
    id: 'conv-4',
    phone: '919876543210',
    user_name: 'Rahul Sharma',
    message: 'Nyati Elysia Luxury Towers (Kharadi, Pune) ka current progress **78%** hai.\n\n📍 Status: Under Construction (Floor 45/52 RCC Slab in progress)\n📅 Expected Handover: **December 2027**\n📜 RERA Registration: P52100001345\n\nKya aap brochure download karna chahte hain ya site visit schedule karein?',
    sender: 'bot',
    msg_type: 'text',
    timestamp: new Date(Date.now() - 7090000).toISOString()
  }
];

module.exports = {
  seedProjects,
  seedKnowledgeBase,
  seedTickets,
  seedConversations
};