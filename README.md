# Claude Slack Bot

A Slack bot that connects your team to Claude Code CLI, enabling:
- **Codebase Q&A** - Ask questions about your code directly from Slack
- **Issue Resolution** - Debug errors and get fixes without leaving Slack
- **PR Creation** - Have Claude fix issues and create pull requests
- **DevOps Insights** - Check Render deployments, Vercel, and databases
- **Conversation Continuity** - Follow-up in threads to continue the same session

## How It Works

```
┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│   Slack     │────▶│  This Bot    │────▶│ Claude Code │
│   Message   │     │  (Node.js)   │     │    CLI      │
└─────────────┘     └──────────────┘     └─────────────┘
                           │
                    Session Store
                    (thread → session)
```

1. User mentions `@Claude` in Slack or sends a DM
2. Bot extracts the question and runs Claude Code CLI
3. Claude analyzes your codebase and returns a response
4. Response is posted back to Slack in the thread
5. **Thread replies continue the same Claude session!**

## Features

### Conversation Continuity
```
User: @Claude what's causing this TypeError in auth.js?
Bot:  Found the issue at line 42. The user object is undefined...

User: (replies in thread) fix it and create a PR
Bot:  ✓ Fixed the null check. Created PR #123...
```

### External Service Access
Claude can check your infrastructure:
- **Render.com** - Deployment status, logs, service health
- **Vercel** - Deployment previews, build status
- **Database** - Query data, check schema
- **GitHub** - Create PRs, check CI status

## Prerequisites

1. **Node.js 18+**
2. **Claude Code CLI** - Install with:
   ```bash
   npm install -g @anthropic-ai/claude-code
   ```
3. **Slack App** - Create at https://api.slack.com/apps

## Slack App Setup

### 1. Create a New App
- Go to https://api.slack.com/apps
- Click "Create New App" → "From scratch"
- Name it (e.g., "Claude") and select your workspace

### 2. Enable Socket Mode
- Go to **Socket Mode** in the sidebar
- Toggle **Enable Socket Mode** ON
- Create an App-Level Token with `connections:write` scope
- Save the token (starts with `xapp-`)

### 3. Add Bot Permissions
Go to **OAuth & Permissions** → **Scopes** → **Bot Token Scopes**:
- `app_mentions:read` - Read @mentions
- `chat:write` - Send messages
- `im:history` - Read DM history
- `im:read` - Access DM info
- `im:write` - Send DMs

### 4. Enable Events
Go to **Event Subscriptions**:
- Toggle **Enable Events** ON
- Under **Subscribe to bot events**, add:
  - `app_mention`
  - `message.im`

### 5. Install to Workspace
- Go to **Install App**
- Click **Install to Workspace**
- Copy the **Bot User OAuth Token** (starts with `xoxb-`)

### 6. Get Signing Secret
- Go to **Basic Information**
- Copy the **Signing Secret**

## Installation

```bash
# Clone and install
cd claude-slack
npm install

# Configure environment
cp .env.example .env
# Edit .env with your values
```

## Configuration

Edit `.env`:

```bash
# Required - Slack credentials
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_SIGNING_SECRET=your-signing-secret
SLACK_APP_TOKEN=xapp-your-app-token

# Required - Codebase to analyze
CODEBASE_PATH=/Users/yourname/Documents/your-project

# Optional - External services
RENDER_API_KEY=rnd_xxx
VERCEL_TOKEN=xxx
DATABASE_URL=postgresql://...
GITHUB_TOKEN=ghp_xxx
```

## Running Locally (Mac Studio)

The bot uses **Socket Mode** - no ngrok or public URL needed! It connects outbound to Slack via WebSocket.

### Development (with auto-reload)
```bash
npm run dev
```

### Production
```bash
npm start
```

You'll see:
```
⚡️ Claude Slack Bot is running!

Configuration:
  📁 Codebase: /path/to/your/codebase
  🔌 Mode: Socket Mode (no public URL needed)
  ⏱️  Timeout: 600s

External Services:
  🚀 Render: ✓ configured
  ▲  Vercel: ✓ configured
  🗄️  Database: ✓ configured
  🐙 GitHub: ✓ configured

Ready to receive messages!
```

## Usage Examples

### Ask about code
```
@Claude what does the authentication middleware do?
```

### Debug an error
```
@Claude I'm getting "TypeError: Cannot read property 'id' of undefined"
in the user service. What's wrong?
```

### Get a fix (reply in thread)
```
@Claude fix it and create a PR
```

### Check deployments
```
@Claude what's the status of our Render deployment?
```

### Query database
```
@Claude how many users signed up this week?
```

## Architecture

```
src/
├── index.js          # Slack event handlers
├── claude-runner.js  # Claude CLI spawner with session support
└── session-store.js  # Thread-to-session mapping
```

### Session Management
- Each Slack thread maps to a Claude session ID
- Replies in a thread continue the same conversation
- Sessions expire after 2 hours of inactivity
- Cleanup runs every 30 minutes

### Claude CLI Flags
The bot runs Claude with:
- `--dangerously-skip-permissions` - Autonomous operation without prompts
- `--output-format json` - Structured output for session tracking
- `--resume <sessionId>` - Continue previous sessions

### Security Notes
- Runs with `--dangerously-skip-permissions` for autonomous operation
- Only add this bot to trusted, private channels
- All env vars are passed to Claude for service access
- Sessions are in-memory (lost on restart)

## Troubleshooting

### Bot not responding
1. Check the bot is running (`npm run dev`)
2. Verify Slack tokens in `.env`
3. Ensure bot is invited to the channel
4. Check Socket Mode is enabled in Slack app settings

### Claude errors
1. Verify Claude CLI is installed: `claude --version`
2. Check `CODEBASE_PATH` exists and is accessible
3. Look at console logs for detailed errors

### Session not continuing
1. Reply in the same thread (not a new message)
2. Check console for session ID logging
3. Sessions expire after 2 hours

## Development

```bash
# Verify tooling
./scripts/verify-tooling.sh

# Run security checks
./scripts/security-check.sh

# Check for issues
npm audit
```

## Configuration Options

| Variable | Description | Default |
|----------|-------------|---------|
| `SLACK_BOT_TOKEN` | Bot OAuth token | Required |
| `SLACK_SIGNING_SECRET` | Signing secret | Required |
| `SLACK_APP_TOKEN` | App-level token for Socket Mode | Required |
| `CODEBASE_PATH` | Path to analyze | Current directory |
| `PORT` | Server port | 3000 |
| `MAX_RESPONSE_LENGTH` | Max response chars | 4000 |
| `CLAUDE_TIMEOUT_MS` | CLI timeout in ms | 600000 (10 min) |
| `RENDER_API_KEY` | Render.com API key | Optional |
| `VERCEL_TOKEN` | Vercel API token | Optional |
| `DATABASE_URL` | PostgreSQL connection | Optional |
| `GITHUB_TOKEN` | GitHub token for PRs | Optional |

## License

MIT
