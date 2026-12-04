import { execFile } from 'node:child_process';
import { access, constants, realpath } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { GrindError } from '../errors.ts';
import { isRecord } from '../frontmatter.ts';
import type { Engine, EngineSettings } from './config.ts';
import type { TurnKind } from './protocol.ts';

const exec = promisify(execFile);

// In dontAsk mode, sandbox auto-allow alone can still deny commands outside cwd.
export const CLAUDE_PARTICIPANT_TOOLS = 'Read,Grep,Glob,Bash,WebFetch,WebSearch';

export const CLAUDE_PARTICIPANT_SETTINGS = {
  sandbox: {
    enabled: true,
    failIfUnavailable: true,
    autoAllowBashIfSandboxed: true,
    allowUnsandboxedCommands: false,
    // Go-based clients such as gh use macOS trustd for TLS verification.
    network: { allowedDomains: ['*'], allowMachLookup: ['com.apple.trustd.agent'] },
  },
};

export interface ResolvedExecutable {
  engine: Engine;
  /** How the path was chosen; personal settings are the only way to name a specific file. */
  source: 'personal' | 'path';
  path: string;
  realPath: string;
  version: string;
}

export async function resolveExecutable(engine: Engine, settings: EngineSettings | undefined, env: NodeJS.ProcessEnv = process.env): Promise<ResolvedExecutable> {
  let candidate: string | null = null;
  let source: ResolvedExecutable['source'] = 'path';
  if (settings) {
    candidate = settings.executable;
    source = 'personal';
  } else {
    for (const dir of (env['PATH'] ?? '').split(path.delimiter).filter(Boolean)) {
      const file = path.join(dir, engine === 'antigravity' ? 'agy' : engine);
      try {
        await access(file, constants.X_OK);
      } catch {
        continue;
      }
      candidate = file;
      break;
    }
  }
  if (candidate === null) throw new GrindError('ENGINE_UNAVAILABLE', `No ${engine} executable found on PATH; set engines.${engine}.executable in personal settings`);
  let realPath: string;
  try {
    await access(candidate, constants.X_OK);
    realPath = await realpath(candidate);
  } catch {
    throw new GrindError('ENGINE_UNAVAILABLE', `${engine} executable ${candidate} is not executable`);
  }
  let version: string;
  try {
    version = (await exec(realPath, ['--version'], { timeout: 15_000, env })).stdout.trim();
  } catch (error) {
    throw new GrindError('ENGINE_UNAVAILABLE', `${engine} --version failed: ${(error as Error).message}`);
  }
  return { engine, source, path: candidate, realPath, version };
}

export interface EngineInvocation {
  engine: Engine;
  model: string;
  sessionId: string | null;
  resume: boolean;
  cwd: string;
  schema: object;
  schemaFile: string;
  lastMessageFile: string;
}

/** The working directory must be participant scratch space; the sandbox permits writes there. */
export function engineArgs(invocation: EngineInvocation): string[] {
  if (invocation.engine === 'antigravity') {
    const args = [
      '--model', invocation.model, '--sandbox', '--disable-slash-commands',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--json-schema', invocation.schemaFile,
    ];
    if (invocation.resume) {
      if (!invocation.sessionId) throw new GrindError('DISCUSSION_STATE', 'Resuming Antigravity requires its conversation ID');
      args.push('--conversation', invocation.sessionId);
    }
    return args;
  }
  if (invocation.engine === 'claude') {
    if (invocation.sessionId === null) throw new GrindError('DISCUSSION_STATE', 'Claude turns require an explicit session ID');
    return [
      '-p', '--model', invocation.model,
      invocation.resume ? '--resume' : '--session-id', invocation.sessionId,
      '--strict-mcp-config', '--tools', CLAUDE_PARTICIPANT_TOOLS, '--allowedTools', CLAUDE_PARTICIPANT_TOOLS,
      '--permission-mode', 'dontAsk', '--settings', JSON.stringify(CLAUDE_PARTICIPANT_SETTINGS),
      '--output-format', 'stream-json', '--verbose',
      '--json-schema', JSON.stringify(invocation.schema),
    ];
  }
  // `exec resume` has no --sandbox flag, so both paths set the sandbox through configuration.
  const common = [
    '--skip-git-repo-check', '-m', invocation.model,
    '-c', 'sandbox_mode="workspace-write"', '-c', 'sandbox_workspace_write.network_access=true', '-c', 'approval_policy="never"',
    '--json', '-o', invocation.lastMessageFile, '--output-schema', invocation.schemaFile,
  ];
  if (invocation.resume) {
    if (invocation.sessionId === null) throw new GrindError('DISCUSSION_STATE', 'Resuming a Codex turn requires its thread ID');
    return ['exec', 'resume', invocation.sessionId, ...common, '-'];
  }
  return ['exec', '-C', invocation.cwd, ...common, '-'];
}

export interface EngineEvents {
  sessionId: string | null;
  model: string | null;
  /** The structured final answer, or null when the engine produced none. */
  output: unknown;
  error: string | null;
}

/** Interprets the JSON-lines stream an engine wrote to stdout, plus Codex's last-message file. */
export function parseEngineOutput(engine: Engine, stdout: string, lastMessage: string | null): EngineEvents {
  const events: Array<Record<string, unknown>> = [];
  for (const line of stdout.split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    try {
      events.push(JSON.parse(line) as Record<string, unknown>);
    } catch {
      // Partial lines from an interrupted engine carry no result.
    }
  }
  if (engine === 'antigravity') {
    const init = events.find((event) => event['event'] === 'init');
    const result = events.findLast((event) => event['event'] === 'result')?.['result'];
    const sessionId = init?.['conversation_id'];
    const details = init?.['init'];
    const model = isRecord(details) ? details['model'] : null;
    let error: string | null = null;
    if (!isRecord(result)) error = 'Antigravity produced no result event';
    else if (result['status'] !== 'SUCCESS') error = String(result['error'] ?? result['status'] ?? 'Antigravity turn failed');
    else if (!isRecord(result['structured_output'])) error = 'Antigravity produced no structured result';
    else if (typeof sessionId !== 'string' || !sessionId) error = 'Antigravity produced no conversation ID';
    return {
      sessionId: typeof sessionId === 'string' ? sessionId : null,
      model: typeof model === 'string' ? model : null,
      output: error === null && isRecord(result) ? result['structured_output'] : null,
      error,
    };
  }
  if (engine === 'claude') {
    const init = events.find((event) => event['type'] === 'system' && event['subtype'] === 'init');
    const result = events.findLast((event) => event['type'] === 'result');
    let output: unknown = null;
    let error: string | null = null;
    if (!result) error = 'Claude produced no result event';
    else if (result['is_error'] === true) error = `Claude result error: ${String(result['subtype'] ?? 'unknown')}`;
    else if (result['structured_output'] !== undefined && result['structured_output'] !== null) output = result['structured_output'];
    else output = parseJson(String(result['result'] ?? ''));
    if (error === null && output === null) error = 'Claude result was not JSON';
    return { sessionId: typeof init?.['session_id'] === 'string' ? init['session_id'] : null, model: typeof init?.['model'] === 'string' ? init['model'] : null, output, error };
  }
  const started = events.find((event) => event['type'] === 'thread.started');
  const failed = events.findLast((event) => event['type'] === 'turn.failed' || event['type'] === 'error');
  const completed = events.some((event) => event['type'] === 'turn.completed');
  const output = lastMessage === null ? null : parseJson(lastMessage);
  let error: string | null = null;
  if (failed && !completed) error = `Codex turn failed: ${JSON.stringify(failed['error'] ?? failed['message'] ?? failed)}`;
  else if (output === null) error = 'Codex produced no JSON final message';
  return { sessionId: typeof started?.['thread_id'] === 'string' ? started['thread_id'] : null, model: null, output, error };
}

function parseJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

const issue = (kinds: readonly string[]) => ({
  type: 'object',
  additionalProperties: false,
  required: ['id', 'kind', 'text', 'evidence'],
  properties: { id: { type: 'string' }, kind: { type: 'string', enum: kinds }, text: { type: 'string' }, evidence: { type: 'array', items: { type: 'string' } } },
});

/** Output schema for a turn; strict enough for Codex, which requires every property to be listed as required. */
export function responseSchema(kind: TurnKind): object {
  const envelope = {
    discussionId: { type: 'string' },
    participant: { type: 'string' },
    turnId: { type: 'string' },
    phase: { type: 'string', enum: [kind] },
    revision: { type: ['integer', 'null'] },
    snapshotId: { type: 'string' },
  };
  const specific: Record<TurnKind, Record<string, unknown>> = {
    assess: { summary: { type: 'string' }, findings: { type: 'array', items: issue(['finding', 'objection', 'evidence_request', 'user_question']) } },
    draft: {
      summary: { type: 'string' },
      documents: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['target', 'content'], properties: { target: { type: 'string' }, content: { type: 'string' } } } },
      assumptions: { type: 'array', items: { type: 'string' } },
      dispositions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['issueId', 'disposition', 'rationale'], properties: { issueId: { type: 'string' }, disposition: { type: 'string', enum: ['accepted', 'rejected', 'deferred'] }, rationale: { type: 'string' } } } },
    },
    ratify: { decision: { type: 'string', enum: ['accept', 'object'] }, candidateHash: { type: 'string' }, objections: { type: 'array', items: issue(['objection', 'evidence_request', 'user_question']) } },
  };
  const properties = { ...envelope, ...specific[kind] };
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
}
