import { spawn } from 'child_process';

const MAX_RESPONSE_LENGTH = parseInt(process.env.MAX_RESPONSE_LENGTH || '4000', 10);
const CODEBASE_PATH = process.env.CODEBASE_PATH || process.cwd();
const CLAUDE_TIMEOUT_MS = parseInt(process.env.CLAUDE_TIMEOUT_MS || '600000', 10); // 10 minutes default

/**
 * Run Claude Code CLI with a given prompt and return the result
 * @param {string} prompt - The question/prompt to send to Claude Code
 * @param {Object} options - Options for the Claude run
 * @param {string} options.sessionId - Session ID to resume (optional)
 * @param {boolean} options.continueSession - Whether to continue the last session
 * @returns {Promise<{ response: string, sessionId: string | null }>}
 */
export async function runClaudeCode(prompt, options = {}) {
  return new Promise((resolve, reject) => {
    // Path to MCP config in the codebase
    const mcpConfigPath = `${CODEBASE_PATH}/.mcp.json`;

    const args = [
      '-p',                               // Print mode (non-interactive)
      '--dangerously-skip-permissions',   // Skip permission prompts for autonomous operation
      '--output-format', 'json',          // JSON output to parse session ID
      '--mcp-config', mcpConfigPath,      // Load MCP servers from project config
    ];

    // Resume existing session if provided
    if (options.sessionId) {
      args.push('--resume', options.sessionId);
      console.log(`[Claude Runner] Resuming session: ${options.sessionId}`);
    } else if (options.continueSession) {
      args.push('--continue');
      console.log(`[Claude Runner] Continuing last session`);
    }

    // Add the prompt as positional argument at the end
    args.push(prompt);

    console.log(`[Claude Runner] Starting claude in: ${CODEBASE_PATH}`);
    console.log(`[Claude Runner] Prompt: ${prompt.substring(0, 100)}...`);
    console.log(`[Claude Runner] Args: ${args.join(' ')}`);

    // Environment variables to pass to Claude
    // This gives Claude access to external services
    const claudeEnv = {
      ...process.env,
      // Explicitly include service credentials
      RENDER_API_KEY: process.env.RENDER_API_KEY,
      VERCEL_TOKEN: process.env.VERCEL_TOKEN,
      VERCEL_ORG_ID: process.env.VERCEL_ORG_ID,
      VERCEL_PROJECT_ID: process.env.VERCEL_PROJECT_ID,
      GITHUB_TOKEN: process.env.GITHUB_TOKEN,
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY,
      DATABASE_URL: process.env.DATABASE_URL,
    };

    const claudeProcess = spawn('claude', args, {
      cwd: CODEBASE_PATH,
      env: claudeEnv,
      stdio: ['pipe', 'pipe', 'pipe'],  // Ensure proper I/O handling
    });

    let stdout = '';
    let stderr = '';

    // Close stdin immediately - we're not sending any input
    claudeProcess.stdin.end();

    claudeProcess.stdout.on('data', (data) => {
      stdout += data.toString();
      console.log(`[Claude Runner] Received ${data.length} bytes of output`);
    });

    claudeProcess.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    claudeProcess.on('error', (error) => {
      console.error('[Claude Runner] Process error:', error);
      reject(new Error(`Failed to start Claude Code: ${error.message}`));
    });

    claudeProcess.on('close', (code) => {
      console.log(`[Claude Runner] Process exited with code ${code}`);

      if (code !== 0 && !stdout.trim()) {
        console.error('[Claude Runner] stderr:', stderr);
        reject(new Error(`Claude Code exited with code ${code}: ${stderr || 'Unknown error'}`));
        return;
      }

      // Parse JSON output to extract response and session ID
      const result = parseClaudeOutput(stdout, stderr);
      resolve(result);
    });

    // Set timeout
    const timeout = setTimeout(() => {
      claudeProcess.kill('SIGTERM');
      reject(new Error(`Claude Code timed out after ${CLAUDE_TIMEOUT_MS / 1000} seconds`));
    }, CLAUDE_TIMEOUT_MS);

    claudeProcess.on('close', () => clearTimeout(timeout));
  });
}

/**
 * Parse Claude JSON output to extract response text and session ID
 * @param {string} stdout - Raw stdout from Claude
 * @param {string} stderr - Raw stderr from Claude
 * @returns {{ response: string, sessionId: string | null }}
 */
function parseClaudeOutput(stdout, stderr) {
  let response = '';
  let sessionId = null;

  try {
    // Claude outputs a single JSON object with --output-format json
    const json = JSON.parse(stdout.trim());

    // Extract session ID
    sessionId = json.session_id || json.sessionId || null;

    // Extract response text from 'result' field
    if (json.result) {
      response = json.result;
    } else if (json.content) {
      response = json.content;
    } else if (json.text) {
      response = json.text;
    } else if (json.message) {
      response = json.message;
    }

    // Check for errors
    if (json.is_error || json.type === 'error') {
      response = `Error: ${json.result || json.message || 'Unknown error'}`;
    }

    console.log(`[Claude Runner] Parsed JSON successfully. Type: ${json.type}, Subtype: ${json.subtype}`);

  } catch (e) {
    // If JSON parsing fails, treat as plain text
    console.warn('[Claude Runner] Failed to parse JSON, using raw output:', e.message);
    response = stdout;
  }

  // Clean up response
  response = response.trim();

  if (!response) {
    response = "I processed your request but didn't generate any output.";
  }

  // Format for Slack
  response = formatResponse(response);

  console.log(`[Claude Runner] Extracted session ID: ${sessionId}`);
  console.log(`[Claude Runner] Response length: ${response.length} chars`);

  return { response, sessionId };
}

/**
 * Format the response for Slack
 * @param {string} response - Raw response from Claude Code
 * @returns {string} - Formatted response
 */
function formatResponse(response) {
  let formatted = response.trim();

  // Truncate if too long for Slack
  if (formatted.length > MAX_RESPONSE_LENGTH) {
    formatted = formatted.substring(0, MAX_RESPONSE_LENGTH - 100);
    formatted += '\n\n... _(response truncated due to length)_';
  }

  return formatted;
}
