import { z } from 'zod';
import { generateStructuredJson } from '@/lib/ai/provider';

export interface GitHubEditSuggestion {
  area: string;
  filePath: string;
  issue: string;
  fixSuggestion: string;
}

export interface JevRepoAuditResult {
  owner: string;
  repo: string;
  defaultBranch: string;
  auditedAt: string;
  hadExistingReadme: boolean;
  readmeStatus: 'missing' | 'weak' | 'fair' | 'strong';
  readmeScore: number;
  readmeVerdict: string;
  readmeIssues: string[];
  completionScore: number;
  completionStatus:
    | 'early_prototype'
    | 'in_progress'
    | 'mostly_complete'
    | 'production_ready';
  completedFeatures: string[];
  missingOrIncomplete: string[];
  editSuggestions: GitHubEditSuggestion[];
  honestReadme: string;
  filesInspected: string[];
}

const RepoAuditAiSchema = z.object({
  readmeStatus: z.enum(['missing', 'weak', 'fair', 'strong']),
  readmeScore: z.number().int().min(0).max(100),
  readmeVerdict: z.string().min(10).max(240),
  readmeIssues: z.array(z.string()).max(6),
  completionScore: z.number().int().min(0).max(100),
  completionStatus: z.enum([
    'early_prototype',
    'in_progress',
    'mostly_complete',
    'production_ready',
  ]),
  completedFeatures: z.array(z.string()).max(8),
  missingOrIncomplete: z.array(z.string()).max(8),
  editSuggestions: z
    .array(
      z.object({
        area: z.string(),
        filePath: z.string(),
        issue: z.string(),
        fixSuggestion: z.string(),
      }),
    )
    .max(6),
  honestReadme: z.string().min(80).max(9000),
});

const IGNORED_PATH_RE =
  /(^|\/)(node_modules|\.next|dist|build|\.git|coverage|__pycache__|\.venv|venv|\.turbo|out)\//i;
const BINARY_OR_LOCK_RE =
  /(\.png|\.jpe?g|\.gif|\.webp|\.ico|\.svg|\.pdf|\.zip|\.woff2?|\.mp4|\.webm|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|\.pyc)$/i;

/**
 * Extracts `{ owner, repo }` from a GitHub repository URL or `owner/repo` string.
 */
export function parseGitHubRepoUrl(
  rawUrl: string,
): { owner: string; repo: string } | null {
  const cleaned = rawUrl.trim().replace(/\.git$/i, '');
  if (!cleaned) return null;

  const urlMatch = cleaned.match(
    /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i,
  );
  if (urlMatch?.[1] && urlMatch?.[2]) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  const slugMatch = cleaned.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch?.[1] && slugMatch?.[2]) {
    return { owner: slugMatch[1], repo: slugMatch[2] };
  }

  return null;
}

function buildGitHubHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'WRESUME-App',
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return headers;
}

function rankInspectableFile(filePath: string): number {
  const low = filePath.toLowerCase();
  if (/^(package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod)$/.test(low))
    return 100;
  if (/^(dockerfile|docker-compose\.ya?ml|\.env\.example|env\.example)$/.test(low))
    return 90;
  if (/^(src\/app\/page\.tsx|src\/main\.tsx|app\.py|main\.py|server\.py|index\.(ts|js|py))$/.test(low))
    return 88;
  if (/^(next\.config\.|vite\.config\.|tsconfig\.json)/.test(low)) return 75;
  if (/(test|spec)\.(ts|tsx|js|py)$/.test(low)) return 70;
  if (/\.(tsx|ts|py|js|jsx|go|rs|sql)$/.test(low)) {
    const depth = filePath.split('/').length;
    return Math.max(20, 68 - depth * 6);
  }
  return 10;
}

async function fetchFileSnippet(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
  headers: Record<string, string>,
): Promise<string | null> {
  try {
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
      { headers },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      content?: string;
      encoding?: string;
      size?: number;
    };
    if (!json.content || json.encoding !== 'base64') return null;
    const decoded = Buffer.from(
      json.content.replace(/\n/g, ''),
      'base64',
    ).toString('utf8');
    return decoded.slice(0, 2200);
  } catch {
    return null;
  }
}

/**
 * Inspects a GitHub repository's file tree, existing README, commits, and key code files,
 * then runs JEV AI review to grade the README, write an honest README.md, and audit project completeness.
 */
export async function runJevRepoAudit(params: {
  owner: string;
  repo: string;
  token?: string | null;
  preferredProvider?: 'gemini' | 'groq' | null;
}): Promise<JevRepoAuditResult> {
  const { owner, repo, token, preferredProvider } = params;
  const headers = buildGitHubHeaders(token);

  const repoRes = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    { headers },
  );
  if (!repoRes.ok) {
    throw new Error(
      repoRes.status === 404
        ? `Repository ${owner}/${repo} was not found (if private, connect a GitHub token first).`
        : repoRes.status === 403
          ? 'GitHub API rate limit reached. Connect a GitHub token to continue.'
          : `GitHub returned ${repoRes.status} for ${owner}/${repo}.`,
    );
  }

  const repoMeta = (await repoRes.json()) as {
    name: string;
    description: string | null;
    default_branch: string;
    language: string | null;
    topics?: string[];
    homepage?: string | null;
    stargazers_count: number;
    pushed_at: string;
  };
  const defaultBranch = repoMeta.default_branch || 'main';

  const [readmeRes, treeRes, commitsRes] = await Promise.all([
    fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
      { headers },
    ),
    fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
      { headers },
    ),
    fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=8`,
      { headers },
    ),
  ]);

  let existingReadme = '';
  let hadExistingReadme = false;
  if (readmeRes.ok) {
    const readmeJson = (await readmeRes.json()) as {
      content?: string;
      encoding?: string;
    };
    if (readmeJson.content && readmeJson.encoding === 'base64') {
      existingReadme = Buffer.from(
        readmeJson.content.replace(/\n/g, ''),
        'base64',
      ).toString('utf8');
      hadExistingReadme = existingReadme.trim().length > 0;
    }
  }

  const treeJson = (treeRes.ok ? await treeRes.json() : {}) as {
    tree?: { path: string; type: string; size?: number }[];
  };
  const allFiles = (treeJson.tree ?? [])
    .filter(
      (item) =>
        item.type === 'blob' &&
        !IGNORED_PATH_RE.test(item.path) &&
        !BINARY_OR_LOCK_RE.test(item.path),
    )
    .map((item) => item.path)
    .slice(0, 220);

  const commitsJson = (commitsRes.ok ? await commitsRes.json() : []) as {
    commit?: { message?: string; author?: { date?: string } };
  }[];
  const recentCommits = commitsJson
    .map((c) => {
      const msg = (c.commit?.message ?? '').split('\n')[0].trim();
      const dt = (c.commit?.author?.date ?? '').slice(0, 10);
      return msg ? `${dt ? `${dt}: ` : ''}${msg}` : '';
    })
    .filter(Boolean);

  const prioritizedPaths = allFiles
    .filter((p) => p.toLowerCase() !== 'readme.md')
    .sort((a, b) => rankInspectableFile(b) - rankInspectableFile(a))
    .slice(0, 10);

  const snippets = await Promise.all(
    prioritizedPaths.map(async (filePath) => {
      const content = await fetchFileSnippet(
        owner,
        repo,
        defaultBranch,
        filePath,
        headers,
      );
      return content ? { filePath, content } : null;
    }),
  );

  const validSnippets = snippets.filter(
    (s): s is { filePath: string; content: string } => Boolean(s),
  );
  const filesInspected = validSnippets.map((s) => s.filePath);

  const systemPrompt = [
    'You are JEV, WRESUME’s strict engineering code reviewer and technical writer.',
    'Analyze ONLY the real GitHub metadata, file tree, commits, and code snippets provided.',
    'Rules:',
    '1. Be ruthlessly honest. Never invent features, setup commands, env vars, benchmarks, or test coverage that do not appear in the repo tree or files.',
    '2. Judge whether the existing README accurately explains what the repo actually contains, how to run it, required env vars, architecture/files, and honest limitations.',
    '3. Evaluate whether the project itself is complete or has missing/unfinished pieces (TODOs, stubbed handlers, missing error handling, missing tests, missing .env.example, unreachable routes, hardcoded mock data).',
    '4. For editSuggestions, give concrete file-level improvements referencing actual file paths from the tree.',
    '5. Write honestReadme in clean Markdown tailored to this exact repo, clearly separating working features from current gaps/roadmap if incomplete.',
  ].join('\n');

  const userPrompt = [
    `Repository: ${owner}/${repo} (branch: ${defaultBranch})`,
    `Language: ${repoMeta.language ?? 'Unknown'} | Topics: ${(repoMeta.topics ?? []).join(', ') || 'None'} | Stars: ${repoMeta.stargazers_count}`,
    `Description: ${repoMeta.description ?? 'None'}`,
    `Homepage: ${repoMeta.homepage || 'None'}`,
    '',
    'Recent commits:',
    recentCommits.length ? recentCommits.join('\n') : '(No recent commits fetched)',
    '',
    `File tree (${allFiles.length} non-binary files):`,
    allFiles.slice(0, 120).join('\n'),
    '',
    hadExistingReadme
      ? `Current README.md (${existingReadme.length} chars):\n"""\n${existingReadme.slice(0, 3500)}\n"""`
      : 'Current README.md: NONE (missing)',
    '',
    'Inspected code & config files:',
    ...validSnippets.map(
      (s) => `--- FILE: ${s.filePath} ---\n${s.content}\n`,
    ),
  ].join('\n');

  const { data } = await generateStructuredJson({
    systemPrompt,
    userPrompt,
    schema: RepoAuditAiSchema,
    preferredProvider: preferredProvider ?? undefined,
  });

  return {
    owner,
    repo,
    defaultBranch,
    auditedAt: new Date().toISOString(),
    hadExistingReadme,
    readmeStatus: data.readmeStatus,
    readmeScore: data.readmeScore,
    readmeVerdict: data.readmeVerdict,
    readmeIssues: data.readmeIssues,
    completionScore: data.completionScore,
    completionStatus: data.completionStatus,
    completedFeatures: data.completedFeatures,
    missingOrIncomplete: data.missingOrIncomplete,
    editSuggestions: data.editSuggestions,
    honestReadme: data.honestReadme,
    filesInspected,
  };
}

/**
 * Commits & pushes `README.md` directly to a GitHub repository via the Contents API.
 */
export async function pushGitHubReadme(params: {
  owner: string;
  repo: string;
  token: string;
  content: string;
  commitMessage?: string;
}): Promise<{
  htmlUrl: string;
  commitUrl: string;
  commitSha: string;
  created: boolean;
}> {
  const { owner, repo, token, content, commitMessage } = params;
  const headers = buildGitHubHeaders(token);
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/README.md`;

  let existingSha: string | undefined;
  const existingRes = await fetch(endpoint, { headers });
  if (existingRes.ok) {
    const existingJson = (await existingRes.json()) as { sha?: string };
    existingSha = existingJson.sha;
  }

  const putRes = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message:
        commitMessage?.trim() ||
        (existingSha
          ? 'docs: update honest README.md via WRESUME JEV'
          : 'docs: add honest README.md via WRESUME JEV'),
      content: Buffer.from(content, 'utf8').toString('base64'),
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errBody = (await putRes.json().catch(() => ({}))) as {
      message?: string;
    };
    throw new Error(
      putRes.status === 401 || putRes.status === 403
        ? `GitHub push denied (${putRes.status}): ensure your GitHub token has Contents Read & Write permission for ${owner}/${repo}.`
        : errBody.message || `GitHub push failed (${putRes.status}).`,
    );
  }

  const putJson = (await putRes.json()) as {
    content?: { html_url?: string };
    commit?: { sha?: string; html_url?: string };
  };

  return {
    htmlUrl:
      putJson.content?.html_url || `https://github.com/${owner}/${repo}#readme`,
    commitUrl:
      putJson.commit?.html_url ||
      `https://github.com/${owner}/${repo}/commits`,
    commitSha: putJson.commit?.sha || '',
    created: !existingSha,
  };
}
