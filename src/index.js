import 'dotenv/config';
import pkg from '@slack/bolt';
const { App } = pkg;
import { runClaudeCode } from './claude-runner.js';
import { getThreadKey, getSession, setSession } from './session-store.js';

// Validate required environment variables
const requiredEnvVars = ['SLACK_BOT_TOKEN', 'SLACK_SIGNING_SECRET', 'SLACK_APP_TOKEN'];
const missingEnvVars = requiredEnvVars.filter(key => !process.env[key]);
if (missingEnvVars.length > 0) {
  console.error(`Missing required environment variables: ${missingEnvVars.join(', ')}`);
  console.error('Copy .env.example to .env and fill in the values.');
  process.exit(1);
}

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
});

// Store for tracking in-progress requests to avoid duplicates
const processingRequests = new Set();

// Debug: log all incoming events
app.use(async ({ payload, event, body, next }) => {
  console.log(`[DEBUG] Incoming:`, body?.event?.type || payload?.type || 'unknown');
  await next();
});

/**
 * Handle a message (either @mention or DM)
 * @param {Object} params - Event parameters
 * @param {Object} params.event - Slack event object
 * @param {Object} params.client - Slack client
 * @param {string} params.question - The extracted question
 * @param {string} params.threadTs - Thread timestamp for replies
 * @param {boolean} params.isThreadReply - Whether this is a reply in a thread
 */
async function handleMessage({ event, client, question, threadTs, isThreadReply }) {
  const channel = event.channel;

  // Determine the thread key for session tracking
  // Use the parent thread_ts if it's a reply, otherwise use the message ts
  const sessionThreadTs = event.thread_ts || event.ts;
  const threadKey = getThreadKey(channel, sessionThreadTs);

  // Check for existing session
  const existingSession = getSession(threadKey);
  const sessionId = existingSession?.sessionId || null;

  if (sessionId) {
    console.log(`[Bot] Found existing session for thread: ${sessionId}`);
  } else {
    console.log(`[Bot] Starting new session for thread: ${threadKey}`);
  }

  // Send a "thinking" message
  const thinkingMsg = await client.chat.postMessage({
    channel: channel,
    thread_ts: threadTs,
    text: sessionId
      ? ":brain: Continuing conversation with Claude Code..."
      : ":thinking_face: Analyzing with Claude Code... This may take a moment.",
  });

  console.log(`[${new Date().toISOString()}] Processing: ${question.substring(0, 100)}...`);

  // Run Claude Code with session context
  const result = await runClaudeCode(question, { sessionId });

  // Store the session ID for future messages in this thread
  if (result.sessionId) {
    setSession(threadKey, result.sessionId);
  }

  // Update the thinking message with the result
  await client.chat.update({
    channel: channel,
    ts: thinkingMsg.ts,
    text: result.response,
  });

  console.log(`[${new Date().toISOString()}] Response sent successfully`);
}

// Listen for app_mention events (when someone @mentions the bot in a channel)
app.event('app_mention', async ({ event, client, say }) => {
  const requestId = `mention-${event.channel}-${event.ts}`;

  // Prevent duplicate processing
  if (processingRequests.has(requestId)) {
    return;
  }
  processingRequests.add(requestId);

  try {
    // Extract the question (remove the bot mention)
    const question = event.text.replace(/<@[A-Z0-9]+>/g, '').trim();

    if (!question) {
      await say({
        text: "Please include a question after mentioning me! For example: `@Claude what does this function do?`",
        thread_ts: event.ts,
      });
      return;
    }

    // Determine if this is a thread reply
    const isThreadReply = !!event.thread_ts;
    const threadTs = event.thread_ts || event.ts;

    await handleMessage({
      event,
      client,
      question,
      threadTs,
      isThreadReply,
    });

  } catch (error) {
    console.error('Error processing mention:', error);
    await say({
      text: `:x: Sorry, I encountered an error: ${error.message}`,
      thread_ts: event.thread_ts || event.ts,
    });
  } finally {
    processingRequests.delete(requestId);
  }
});

// Listen for direct messages
app.message(async ({ message, client }) => {
  console.log(`[DEBUG] Message received:`, message.text?.substring(0, 50));

  // Ignore bot messages
  if (message.bot_id) {
    console.log(`[DEBUG] Ignoring bot message`);
    return;
  }

  // For DMs, we handle both new messages and thread replies
  const requestId = `dm-${message.channel}-${message.ts}`;
  if (processingRequests.has(requestId)) {
    return;
  }
  processingRequests.add(requestId);

  try {
    const question = message.text?.trim();

    if (!question) {
      return;
    }

    // Determine if this is a thread reply
    const isThreadReply = !!message.thread_ts;
    const threadTs = message.thread_ts || message.ts;

    await handleMessage({
      event: message,
      client,
      question,
      threadTs,
      isThreadReply,
    });

  } catch (error) {
    console.error('Error processing DM:', error);
    await client.chat.postMessage({
      channel: message.channel,
      thread_ts: message.thread_ts || message.ts,
      text: `:x: Sorry, I encountered an error: ${error.message}`,
    });
  } finally {
    processingRequests.delete(requestId);
  }
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  await app.stop();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('Received SIGINT, shutting down gracefully...');
  await app.stop();
  process.exit(0);
});

// Start the app
(async () => {
  const port = process.env.PORT || 3000;
  await app.start(port);

  console.log('');
  console.log('⚡️ Claude Slack Bot is running!');
  console.log('');
  console.log('Configuration:');
  console.log(`  📁 Codebase: ${process.env.CODEBASE_PATH || '(current directory)'}`);
  console.log(`  🔌 Mode: Socket Mode (no public URL needed)`);
  console.log(`  ⏱️  Timeout: ${(parseInt(process.env.CLAUDE_TIMEOUT_MS || '600000') / 1000)}s`);
  console.log('');
  console.log('External Services:');
  console.log(`  🚀 Render: ${process.env.RENDER_API_KEY ? '✓ configured' : '✗ not configured'}`);
  console.log(`  ▲  Vercel: ${process.env.VERCEL_TOKEN ? '✓ configured' : '✗ not configured'}`);
  console.log(`  🗄️  Database: ${process.env.DATABASE_URL ? '✓ configured' : '✗ not configured'}`);
  console.log(`  🐙 GitHub: ${process.env.GITHUB_TOKEN ? '✓ configured' : '✗ not configured'}`);
  console.log('');
  console.log('Ready to receive messages!');
})();
