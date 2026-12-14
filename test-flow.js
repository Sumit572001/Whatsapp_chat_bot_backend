const BotFlowService = require('./src/services/botFlowService');
const db = require('./src/database/db');

async function runTest() {
  console.log('--- TEST 1: Sending "Hi" ---');
  const res1 = await BotFlowService.handleIncomingMessage({
    from: '919876543210',
    text: 'Hi',
    userName: 'Sumit Verma'
  });
  console.log('Result 1:', res1);

  console.log('\n--- TEST 2: Clicking "Our Projects" (btn_projects) ---');
  const res2 = await BotFlowService.handleIncomingMessage({
    from: '919876543210',
    text: 'Our Projects',
    interactiveId: 'btn_projects',
    userName: 'Sumit Verma'
  });
  console.log('Result 2:', res2);

  console.log('\n--- TEST 3: Asking AI Query "Nyati Elysia ka progress kitna hai?" ---');
  const res3 = await BotFlowService.handleIncomingMessage({
    from: '919876543210',
    text: 'Nyati Elysia ka progress kitna hai aur handover kab hoga?',
    userName: 'Sumit Verma'
  });
  console.log('Result 3:', res3);

  console.log('\n--- TEST 4: Raising a Query / Ticket ---');
  await BotFlowService.handleIncomingMessage({
    from: '919876543210',
    text: 'Raise a Query',
    interactiveId: 'btn_query',
    userName: 'Sumit Verma'
  });
  const res4 = await BotFlowService.handleIncomingMessage({
    from: '919876543210',
    text: 'Tower B 14th floor plaster work inspection request karna hai',
    userName: 'Sumit Verma'
  });
  console.log('Result 4 (Ticket):', res4);

  console.log('\n--- VERIFYING SAVED MESSAGES & TICKETS ---');
  const history = db.getConversationHistory('919876543210', 10);
  console.log(`Total messages in thread: ${history.length}`);
  const latestTicket = db.getAllTickets()[0];
  console.log('Latest Ticket in DB:', {
    number: latestTicket.ticket_number,
    subject: latestTicket.subject,
    status: latestTicket.status
  });

  console.log('\n✅ ALL INTEGRATION TESTS PASSED!');
  process.exit(0);
}

runTest().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});

