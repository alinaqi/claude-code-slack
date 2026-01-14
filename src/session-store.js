/**
 * Session Store - Maps Slack threads to Claude session IDs
 * Enables conversation continuity across thread replies
 */

// In-memory store: threadKey -> { sessionId, lastActivity, conversationId }
const sessions = new Map();

// Session timeout: 2 hours of inactivity
const SESSION_TIMEOUT_MS = 2 * 60 * 60 * 1000;

/**
 * Generate a unique thread key from Slack event
 * @param {string} channel - Slack channel ID
 * @param {string} threadTs - Thread timestamp (or message ts for new threads)
 * @returns {string} - Unique thread key
 */
export function getThreadKey(channel, threadTs) {
  return `${channel}:${threadTs}`;
}

/**
 * Get session for a thread
 * @param {string} threadKey - Thread key from getThreadKey()
 * @returns {{ sessionId: string, conversationId: string } | null}
 */
export function getSession(threadKey) {
  const session = sessions.get(threadKey);

  if (!session) {
    return null;
  }

  // Check if session has expired
  if (Date.now() - session.lastActivity > SESSION_TIMEOUT_MS) {
    sessions.delete(threadKey);
    console.log(`[Session Store] Session expired for thread: ${threadKey}`);
    return null;
  }

  // Update last activity
  session.lastActivity = Date.now();
  return {
    sessionId: session.sessionId,
    conversationId: session.conversationId
  };
}

/**
 * Store session for a thread
 * @param {string} threadKey - Thread key from getThreadKey()
 * @param {string} sessionId - Claude session ID
 * @param {string} conversationId - Claude conversation ID (optional)
 */
export function setSession(threadKey, sessionId, conversationId = null) {
  sessions.set(threadKey, {
    sessionId,
    conversationId,
    lastActivity: Date.now(),
    createdAt: sessions.has(threadKey)
      ? sessions.get(threadKey).createdAt
      : Date.now()
  });
  console.log(`[Session Store] Stored session ${sessionId} for thread: ${threadKey}`);
}

/**
 * Delete session for a thread
 * @param {string} threadKey - Thread key
 */
export function deleteSession(threadKey) {
  sessions.delete(threadKey);
  console.log(`[Session Store] Deleted session for thread: ${threadKey}`);
}

/**
 * Get all active sessions (for debugging)
 * @returns {Map} - All sessions
 */
export function getAllSessions() {
  return sessions;
}

/**
 * Clean up expired sessions (call periodically)
 */
export function cleanupExpiredSessions() {
  const now = Date.now();
  let cleaned = 0;

  for (const [key, session] of sessions.entries()) {
    if (now - session.lastActivity > SESSION_TIMEOUT_MS) {
      sessions.delete(key);
      cleaned++;
    }
  }

  if (cleaned > 0) {
    console.log(`[Session Store] Cleaned up ${cleaned} expired sessions`);
  }
}

// Run cleanup every 30 minutes
setInterval(cleanupExpiredSessions, 30 * 60 * 1000);
