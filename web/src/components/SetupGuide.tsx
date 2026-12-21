// Shown once after a token is created: the token itself, then one ready-to-paste setup
// script per shell (macOS/Linux, Git Bash, PowerShell, VS Code, per-project .mcp.json),
// each with a Copy button. The token appears only here; closing the dialog forgets it.
import { useState } from 'react';
import { AFTER, SHELLS, setupScript, type Shell } from '../setup-scripts';

const guessShell = (): Shell => (/Win/i.test(navigator.platform || navigator.userAgent) ? 'powershell' : 'mac');

export function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="relative">
      <pre aria-label={label} className="max-h-72 overflow-auto rounded-lg bg-slate-900 dark:bg-black p-3 pr-20 font-mono text-xs leading-relaxed text-slate-100">{text}</pre>
      <button onClick={copy} className="absolute top-2 right-2 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20">
        {copied ? 'Copied ✓' : 'Copy'}
      </button>
    </div>
  );
}

export function SetupGuide({ token, mcpUrl }: { token: string; mcpUrl: string }) {
  const [shell, setShell] = useState<Shell>(guessShell);
  const current = SHELLS.find((s) => s.id === shell)!;
  return (
    <div className="space-y-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-4 ring-1 ring-emerald-200 dark:ring-emerald-900">
      <div>
        <p className="font-medium text-emerald-900 dark:text-emerald-200">Token created — it is shown only now.</p>
        <p className="text-emerald-900/80 dark:text-emerald-200/80">Pick where you use Claude Code and paste the block. It connects Claude Code to Swimlane, adds a short note to your CLAUDE.md telling Claude how to use the board, and checks the connection.</p>
      </div>
      <CopyBlock text={token} label="Your new token" />
      <div role="tablist" aria-label="Where do you use Claude Code?" className="flex flex-wrap gap-1">
        {SHELLS.map((s) => (
          <button key={s.id} role="tab" aria-selected={shell === s.id} onClick={() => setShell(s.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${shell === s.id ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-700'}`}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-400">{current.hint}</p>
      {shell === 'vscode' ? (
        <>
          <p className="rounded-lg bg-white dark:bg-slate-900 p-3 text-sm text-slate-700 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700">{AFTER.vscode}</p>
          <CopyBlock text={setupScript(guessShell(), mcpUrl, token)} label="Setup for VS Code's terminal on this computer" />
        </>
      ) : (
        <>
          <CopyBlock text={setupScript(shell, mcpUrl, token)} label={`Setup for ${current.label}`} />
          <p className="text-xs text-slate-600 dark:text-slate-400">{AFTER[shell]}</p>
        </>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">Needs the <code className="font-mono">claude</code> command (Claude Code CLI) on your PATH. To disconnect later: <code className="font-mono">claude mcp remove --scope user swimlane</code>, and revoke the token below.</p>
    </div>
  );
}
