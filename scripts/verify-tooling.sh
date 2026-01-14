#!/bin/bash
set -e

echo "Verifying project tooling..."

# GitHub CLI
if command -v gh &> /dev/null; then
  if gh auth status &> /dev/null; then
    echo "✓ GitHub CLI authenticated"
  else
    echo "✗ GitHub CLI not authenticated. Run: gh auth login"
    exit 1
  fi
else
  echo "⚠ GitHub CLI not installed. Run: brew install gh"
fi

# Claude Code CLI
if command -v claude &> /dev/null; then
  echo "✓ Claude Code CLI installed"
else
  echo "✗ Claude Code CLI not installed. Run: npm install -g @anthropic-ai/claude-code"
  exit 1
fi

# Render CLI (optional)
if command -v render &> /dev/null; then
  echo "✓ Render CLI installed"
else
  echo "⚠ Render CLI not installed (optional). Run: npm install -g @render-oss/render-cli"
fi

# Vercel CLI (optional)
if command -v vercel &> /dev/null; then
  if vercel whoami &> /dev/null 2>&1; then
    echo "✓ Vercel CLI authenticated"
  else
    echo "⚠ Vercel CLI not authenticated. Run: vercel login"
  fi
else
  echo "⚠ Vercel CLI not installed (optional). Run: npm i -g vercel"
fi

# Node.js version check
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -ge 18 ]; then
  echo "✓ Node.js version $(node -v)"
else
  echo "✗ Node.js 18+ required. Current: $(node -v)"
  exit 1
fi

echo ""
echo "Tooling verification complete!"
