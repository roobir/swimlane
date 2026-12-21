// Copy-paste onboarding scripts shown after a token is created, one per shell. Each does
// the whole setup in one paste: (1) register the swimlane MCP server for the user (removing
// an old entry first, so it can be re-run), (2) add the short "how to use the board" note to
// ~/.claude/CLAUDE.md once, (3) check the connection. The VS Code Claude extension shares the
// CLI's configuration, so its tab runs the same commands in VS Code's terminal.

export type Shell = 'mac' | 'gitbash' | 'powershell' | 'vscode' | 'project';

export const SHELLS: { id: Shell; label: string; hint: string }[] = [
  { id: 'mac', label: 'macOS / Linux', hint: 'Paste into Terminal (zsh or bash).' },
  { id: 'gitbash', label: 'Windows · Git Bash', hint: 'Paste into Git Bash.' },
  { id: 'powershell', label: 'Windows · PowerShell', hint: 'Paste into PowerShell (Windows Terminal is fine).' },
  { id: 'vscode', label: 'VS Code', hint: 'The Claude Code extension uses the same settings as the CLI.' },
  { id: 'project', label: 'Per project (.mcp.json)', hint: 'Optional: share the server in a repo without putting the token in it.' },
];

export const CLAUDE_NOTE = `## Swimlane board
- Use the swimlane MCP tools only when my work changes stage: start exploring, start
  building, start testing, blocked, or done. Never per prompt.
- One stable workstream_key per piece of work: "<repo>:<branch>" or a short topic slug.
- Title and summary state the intent in plain words. Never include code, file paths,
  hostnames, IP addresses, ticket contents, customer data, credentials or prompt text.
- If I say "keep this off the board", do not call board_sync_focus for that work.
- When a throwaway spike is abandoned, close it with discard: true.`;

const posix = (url: string, token: string) => `claude mcp remove --scope user swimlane >/dev/null 2>&1
claude mcp add --transport http --scope user swimlane ${url} \\
  --header "Authorization: Bearer ${token}"
mkdir -p ~/.claude
grep -q "## Swimlane board" ~/.claude/CLAUDE.md 2>/dev/null || cat >> ~/.claude/CLAUDE.md <<'SWIMLANE'

${CLAUDE_NOTE}
SWIMLANE
claude mcp list`;

const powershell = (url: string, token: string) => `claude mcp remove --scope user swimlane 2>$null
claude mcp add --transport http --scope user swimlane ${url} \`
  --header "Authorization: Bearer ${token}"
$note = "$HOME\\.claude\\CLAUDE.md"
New-Item -ItemType Directory -Force -Path "$HOME\\.claude" | Out-Null
if (-not ((Test-Path $note) -and (Select-String -Path $note -Pattern '## Swimlane board' -Quiet))) {
  Add-Content -Path $note -Encoding utf8 -Value @'

${CLAUDE_NOTE}
'@
}
claude mcp list`;

const project = (url: string, token: string) => `# 1. Once per computer — keep the token in your environment:
#    macOS/Linux:  echo 'export WORKBOARD_TOKEN="${token}"' >> ~/.zshrc   (or ~/.bashrc)
#    PowerShell:   [Environment]::SetEnvironmentVariable('WORKBOARD_TOKEN', '${token}', 'User')
#    Then open a new terminal.
# 2. In the repo, save this as .mcp.json (safe to commit: Claude Code fills in the token):
{
  "mcpServers": {
    "swimlane": {
      "type": "http",
      "url": "${url}",
      "headers": { "Authorization": "Bearer \${WORKBOARD_TOKEN}" }
    }
  }
}`;

export function setupScript(shell: Shell, url: string, token: string): string {
  if (shell === 'powershell') return powershell(url, token);
  if (shell === 'project') return project(url, token);
  return posix(url, token);
}

export const AFTER: Record<Shell, string> = {
  mac: 'You should see "swimlane: … ✓ Connected". Start a new Claude Code session to use it.',
  gitbash: 'You should see "swimlane: … ✓ Connected". Start a new Claude Code session to use it.',
  powershell: 'You should see "swimlane: … ✓ Connected". Start a new Claude Code session to use it.',
  vscode: 'Open VS Code\'s terminal (Terminal › New Terminal) and paste the block for your shell: the macOS/Linux one on a Mac, the PowerShell one on Windows (or Git Bash if that is your terminal). Then run "Developer: Reload Window" and type /mcp in the Claude panel: swimlane should be connected.',
  project: 'Claude Code asks once to approve the project\'s MCP server. Add the CLAUDE.md note from another tab, or ask Claude to read docs/CLAUDE_SETUP.md.',
};
