import type { SupabaseClient } from '@supabase/supabase-js';
import { getGitHubAccessToken } from '@/lib/github/repoTokens';
import { extractHandleFromUrl } from './catalog';

export interface PublicSyncResult {
  provider: 'github' | 'leetcode' | 'kaggle' | 'huggingface';
  handle: string;
  ok: boolean;
  importedCount: number;
  summary: string;
  error?: string;
}

function makeConnectorFact(
  userId: string,
  order: number,
  fields: {
    fact_type: 'education' | 'experience' | 'project' | 'skill' | 'achievement';
    title: string;
    subtitle?: string;
    organization?: string;
    location?: string;
    start_date?: string;
    end_date?: string;
    is_current?: boolean;
    bullets?: string[];
    metadata?: Record<string, string>;
    source: string;
  },
) {
  return {
    user_id: userId,
    fact_type: fields.fact_type,
    title: fields.title,
    subtitle: fields.subtitle ?? '',
    organization: fields.organization ?? '',
    location: fields.location ?? '',
    start_date: fields.start_date ?? '',
    end_date: fields.end_date ?? '',
    is_current: fields.is_current ?? false,
    bullets: fields.bullets ?? [],
    metadata: fields.metadata ?? {},
    source: fields.source,
    verified: true,
    sort_order: order,
  };
}

async function upsertPublicConnection(
  supabase: SupabaseClient,
  userId: string,
  provider: string,
  handle: string,
  summary: string,
  calendar?: Record<string, number>,
) {
  let preservedToken: unknown;
  if (provider === 'github') {
    const { data: existing } = await supabase
      .from('connections')
      .select('encrypted_tokens')
      .eq('user_id', userId)
      .eq('provider', 'github')
      .eq('account_label', handle)
      .maybeSingle();
    preservedToken = (
      existing?.encrypted_tokens as { encryptedAccessToken?: unknown } | null
    )?.encryptedAccessToken;
  }

  const payload: Record<string, unknown> = { handle, summary };
  if (calendar && Object.keys(calendar).length > 0) {
    payload.calendar = calendar;
  }
  if (preservedToken) {
    payload.encryptedAccessToken = preservedToken;
  }
  const { error } = await supabase.from('connections').upsert(
    {
      user_id: userId,
      provider,
      account_label: handle,
      status: 'connected',
      scopes: preservedToken
        ? ['public_profile', 'repo_write']
        : ['public_profile'],
      encrypted_tokens: payload,
      last_synced_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,provider,account_label' },
  );
  if (error) throw new Error(error.message);
}

/**
 * Fetches daily contribution counts from GitHub's public contributions SVG/markup,
 * falling back cleanly to public push/PR events if markup changes.
 */
async function fetchGitHubCalendar(
  handle: string,
  headers: Record<string, string>,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  try {
    const contribRes = await fetch(
      `https://github.com/users/${encodeURIComponent(handle)}/contributions`,
      { headers: { 'User-Agent': 'WRESUME-App' } },
    );
    if (contribRes.ok) {
      const html = await contribRes.text();
      const levelByDate = new Map<string, number>();
      const tdRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d)"/g;
      let m: RegExpExecArray | null;
      while ((m = tdRegex.exec(html)) !== null) {
        levelByDate.set(m[1], Number(m[2]));
      }
      // Also parse tooltip counts when available ("4 contributions on December 20, 2026")
      const tipRegex =
        />(\d+|No) contributions? on ([A-Za-z]+ \d{1,2})/g;
      const monthMap: Record<string, string> = {
        january: '01', february: '02', march: '03', april: '04',
        may: '05', june: '06', july: '07', august: '08',
        september: '09', october: '10', november: '11', december: '12',
      };
      let tip: RegExpExecArray | null;
      while ((tip = tipRegex.exec(html)) !== null) {
        const rawCount = tip[1] === 'No' ? 0 : Number(tip[1]);
        const [monName, dayStr] = tip[2].split(' ');
        const mm = monthMap[monName.toLowerCase()];
        const dd = dayStr.padStart(2, '0');
        if (mm && rawCount > 0) {
          for (const dateKey of levelByDate.keys()) {
            if (dateKey.endsWith(`-${mm}-${dd}`)) {
              counts[dateKey] = rawCount;
            }
          }
        }
      }
      // Ensure every non-zero level day gets at least a proportional count
      for (const [dateKey, lvl] of levelByDate.entries()) {
        if (lvl > 0 && !counts[dateKey]) {
          counts[dateKey] = lvl === 1 ? 1 : lvl === 2 ? 3 : lvl === 3 ? 5 : 8;
        }
      }
    }
  } catch {
    // Fallback handled below via public events API
  }

  try {
    const eventsRes = await fetch(
      `https://api.github.com/users/${encodeURIComponent(handle)}/events/public?per_page=100`,
      { headers },
    );
    if (eventsRes.ok) {
      const events = (await eventsRes.json()) as { created_at?: string }[];
      for (const ev of events) {
        const d = ev.created_at?.slice(0, 10);
        if (d) {
          counts[d] = Math.max(counts[d] ?? 0, 1);
        }
      }
    }
  } catch {
    // Ignore transient public event errors
  }

  return counts;
}

async function replaceProviderFacts(
  supabase: SupabaseClient,
  userId: string,
  source: string,
  rows: Record<string, unknown>[],
) {
  await supabase
    .from('facts')
    .delete()
    .eq('user_id', userId)
    .eq('source', source);

  if (rows.length > 0) {
    const { error } = await supabase.from('facts').insert(rows);
    if (error) throw new Error(error.message);
  }
}

export async function syncGitHubProfile(
  supabase: SupabaseClient,
  userId: string,
  rawHandle: string,
): Promise<PublicSyncResult> {
  const handle =
    extractHandleFromUrl(rawHandle, 'github.com') ||
    rawHandle.trim().replace(/^@/, '');

  if (!handle) {
    return {
      provider: 'github',
      handle: rawHandle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: 'Enter a valid GitHub username.',
    };
  }

  try {
    const ghToken = await getGitHubAccessToken(supabase, userId);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'WRESUME-App',
    };
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }
    const [userRes, reposRes, githubCalendar] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(handle)}`, {
        headers,
      }),
      fetch(
        `https://api.github.com/users/${encodeURIComponent(handle)}/repos?sort=updated&per_page=12`,
        { headers },
      ),
      fetchGitHubCalendar(handle, headers),
    ]);

    if (!userRes.ok) {
      throw new Error(
        userRes.status === 404
          ? `GitHub user "${handle}" not found.`
          : `GitHub API returned ${userRes.status}.`,
      );
    }

    const reposJson = (reposRes.ok ? await reposRes.json() : []) as {
      name: string;
      description: string | null;
      language: string | null;
      stargazers_count: number;
      fork: boolean;
      html_url: string;
      topics?: string[];
      updated_at: string;
    }[];

    const originalRepos = reposJson.filter((r) => !r.fork);
    const picked = (originalRepos.length > 0 ? originalRepos : reposJson).slice(
      0,
      6,
    );

    const languages = Array.from(
      new Set(picked.map((r) => r.language).filter(Boolean) as string[]),
    );

    const factRows: Record<string, unknown>[] = picked.map((repo, idx) => {
      const stackParts = [
        repo.language,
        ...(repo.topics ?? []).slice(0, 3),
      ].filter(Boolean);
      const bullets: string[] = [];
      if (repo.description?.trim()) bullets.push(repo.description.trim());
      if (repo.stargazers_count > 0) {
        bullets.push(`Earned ${repo.stargazers_count} GitHub stars.`);
      }

      return makeConnectorFact(userId, 100 + idx, {
        fact_type: 'project',
        title: repo.name,
        subtitle: stackParts.join(', '),
        start_date: repo.updated_at.slice(0, 4),
        bullets,
        metadata: { link: repo.html_url },
        source: 'github',
      });
    });

    if (languages.length > 0) {
      factRows.push(
        makeConnectorFact(userId, 150, {
          fact_type: 'skill',
          title: 'GitHub Languages',
          bullets: languages,
          source: 'github',
        }),
      );
    }

    await replaceProviderFacts(supabase, userId, 'github', factRows);

    // Also sync into projects table if not already present (never overwriting existing drafts/audits)
    const { data: existingProjects } = await supabase
      .from('projects')
      .select('name')
      .eq('user_id', userId);
    const existingNames = new Set(
      (existingProjects ?? []).map((p) => p.name.toLowerCase()),
    );
    const missingFromTracker = picked
      .filter((r) => !existingNames.has(r.name.toLowerCase()))
      .slice(0, 4);

    const newProjects = await Promise.all(
      missingFromTracker.map(async (r) => {
        let initialReadme = '';
        let hasReadme = false;
        try {
          const rmRes = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(handle)}/${encodeURIComponent(r.name)}/readme`,
            { headers },
          );
          if (rmRes.ok) {
            const rmJson = (await rmRes.json()) as {
              content?: string;
              encoding?: string;
            };
            if (rmJson.content && rmJson.encoding === 'base64') {
              const decoded = Buffer.from(
                rmJson.content.replace(/\n/g, ''),
                'base64',
              ).toString('utf8');
              if (decoded.trim().length > 0) {
                hasReadme = true;
                initialReadme = decoded;
              }
            }
          }
        } catch {
          // Leave initialReadme blank so user sees Audit option
        }

        return {
          user_id: userId,
          name: r.name,
          repo_url: r.html_url,
          status: 'active',
          next_milestone:
            r.description?.trim() ||
            (hasReadme
              ? `Synced from github.com/${handle}`
              : 'Missing README — run JEV Audit to draft & push'),
          progress: hasReadme ? 70 : 55,
          readme_draft: initialReadme,
        };
      }),
    );
    if (newProjects.length > 0) {
      await supabase.from('projects').insert(newProjects);
    }

    const summary = `Synced ${picked.length} repositories (${languages.slice(0, 4).join(', ') || 'repos'})`;
    await upsertPublicConnection(supabase, userId, 'github', handle, summary, githubCalendar);

    return {
      provider: 'github',
      handle,
      ok: true,
      importedCount: factRows.length,
      summary,
    };
  } catch (err) {
    return {
      provider: 'github',
      handle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: err instanceof Error ? err.message : 'GitHub sync failed.',
    };
  }
}

export async function syncLeetCodeProfile(
  supabase: SupabaseClient,
  userId: string,
  rawHandle: string,
): Promise<PublicSyncResult> {
  const handle =
    extractHandleFromUrl(rawHandle.replace('/u/', '/'), 'leetcode.com') ||
    rawHandle.trim().replace(/^@/, '');

  if (!handle) {
    return {
      provider: 'leetcode',
      handle: rawHandle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: 'Enter a valid LeetCode username.',
    };
  }

  try {
    const query = `
      query userPublic($username: String!) {
        matchedUser(username: $username) {
          username
          profile { ranking }
          submitStatsGlobal {
            acSubmissionNum { difficulty count }
          }
          userCalendar {
            submissionCalendar
          }
          languageProblemCount { languageName problemsSolved }
        }
        userContestRanking(username: $username) {
          rating
          attendedContestsCount
        }
      }
    `;

    const res = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Referer: 'https://leetcode.com/',
        'User-Agent': 'WRESUME-App',
      },
      body: JSON.stringify({ query, variables: { username: handle } }),
    });

    if (!res.ok) {
      throw new Error(`LeetCode GraphQL returned ${res.status}.`);
    }

    const json = (await res.json()) as {
      data?: {
        matchedUser?: {
          username: string;
          profile?: { ranking?: number };
          submitStatsGlobal?: {
            acSubmissionNum?: { difficulty: string; count: number }[];
          };
          userCalendar?: {
            submissionCalendar?: string;
          };
          languageProblemCount?: { languageName: string; problemsSolved: number }[];
        } | null;
        userContestRanking?: {
          rating?: number;
          attendedContestsCount?: number;
        } | null;
      };
    };

    const user = json.data?.matchedUser;
    if (!user) {
      throw new Error(`LeetCode user "${handle}" not found.`);
    }

    const stats = user.submitStatsGlobal?.acSubmissionNum ?? [];
    const total = stats.find((s) => s.difficulty === 'All')?.count ?? 0;
    const med = stats.find((s) => s.difficulty === 'Medium')?.count ?? 0;
    const hard = stats.find((s) => s.difficulty === 'Hard')?.count ?? 0;
    const rating = json.data?.userContestRanking?.rating
      ? Math.round(json.data.userContestRanking.rating)
      : null;

    const topLangs = (user.languageProblemCount ?? [])
      .filter((l) => l.problemsSolved > 0)
      .sort((a, b) => b.problemsSolved - a.problemsSolved)
      .slice(0, 4)
      .map((l) => `${l.languageName} (${l.problemsSolved})`);

    const factRows: Record<string, unknown>[] = [
      makeConnectorFact(userId, 200, {
        fact_type: 'achievement',
        title: `Solved ${total} DSA Problems on LeetCode`,
        organization: 'LeetCode',
        subtitle: `${med} Medium, ${hard} Hard${rating ? ` · Contest rating ${rating}` : ''}`,
        metadata: { link: `https://leetcode.com/u/${handle}/` },
        source: 'leetcode',
      }),
    ];

    if (topLangs.length > 0) {
      factRows.push(
        makeConnectorFact(userId, 201, {
          fact_type: 'skill',
          title: 'Competitive Programming (LeetCode)',
          bullets: topLangs,
          source: 'leetcode',
        }),
      );
    }

    await replaceProviderFacts(supabase, userId, 'leetcode', factRows);

    const leetCalendar: Record<string, number> = {};
    if (user.userCalendar?.submissionCalendar) {
      try {
        const rawMap = JSON.parse(user.userCalendar.submissionCalendar) as Record<string, number>;
        for (const [tsSec, cnt] of Object.entries(rawMap)) {
          const ms = Number(tsSec) * 1000;
          if (!Number.isFinite(ms) || cnt <= 0) continue;
          const dateKey = new Date(ms).toISOString().slice(0, 10);
          leetCalendar[dateKey] = (leetCalendar[dateKey] ?? 0) + Number(cnt);
        }
      } catch {
        // Malformed LeetCode calendar payload ignored cleanly
      }
    }

    const summary = `${total} problems solved (${med}M / ${hard}H${rating ? `, rating ${rating}` : ''})`;
    await upsertPublicConnection(supabase, userId, 'leetcode', handle, summary, leetCalendar);

    return {
      provider: 'leetcode',
      handle,
      ok: true,
      importedCount: factRows.length,
      summary,
    };
  } catch (err) {
    return {
      provider: 'leetcode',
      handle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: err instanceof Error ? err.message : 'LeetCode sync failed.',
    };
  }
}

export async function syncHuggingFaceProfile(
  supabase: SupabaseClient,
  userId: string,
  rawHandle: string,
): Promise<PublicSyncResult> {
  const handle =
    extractHandleFromUrl(rawHandle, 'huggingface.co') ||
    rawHandle.trim().replace(/^@/, '');

  if (!handle) {
    return {
      provider: 'huggingface',
      handle: rawHandle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: 'Enter a valid Hugging Face username.',
    };
  }

  try {
    const [modelsRes, spacesRes] = await Promise.all([
      fetch(
        `https://huggingface.co/api/models?author=${encodeURIComponent(handle)}&limit=5`,
      ),
      fetch(
        `https://huggingface.co/api/spaces?author=${encodeURIComponent(handle)}&limit=5`,
      ),
    ]);

    if (!modelsRes.ok && !spacesRes.ok) {
      throw new Error(`Hugging Face Hub API returned ${modelsRes.status}.`);
    }

    const models = (modelsRes.ok ? await modelsRes.json() : []) as {
      id: string;
      pipeline_tag?: string;
      downloads?: number;
      likes?: number;
    }[];
    const spaces = (spacesRes.ok ? await spacesRes.json() : []) as {
      id: string;
      sdk?: string;
      likes?: number;
    }[];

    const factRows: Record<string, unknown>[] = [];
    let idx = 300;

    for (const s of spaces.slice(0, 4)) {
      factRows.push(
        makeConnectorFact(userId, idx++, {
          fact_type: 'project',
          title: s.id.split('/').pop() || s.id,
          subtitle: `Hugging Face Space${s.sdk ? ` · ${s.sdk}` : ''}`,
          bullets: [
            `Live interactive AI Space hosted on Hugging Face (${s.likes ?? 0} likes).`,
          ],
          metadata: { link: `https://huggingface.co/spaces/${s.id}` },
          source: 'huggingface',
        }),
      );
    }

    for (const m of models.slice(0, 4)) {
      factRows.push(
        makeConnectorFact(userId, idx++, {
          fact_type: 'project',
          title: m.id.split('/').pop() || m.id,
          subtitle: `Hugging Face Model${m.pipeline_tag ? ` · ${m.pipeline_tag}` : ''}`,
          bullets: [
            `Published ML model on Hugging Face (${m.downloads ?? 0} downloads).`,
          ],
          metadata: { link: `https://huggingface.co/${m.id}` },
          source: 'huggingface',
        }),
      );
    }

    if (factRows.length === 0) {
      factRows.push(
        makeConnectorFact(userId, idx++, {
          fact_type: 'achievement',
          title: `Hugging Face Contributor (@${handle})`,
          organization: 'Hugging Face',
          metadata: { link: `https://huggingface.co/${handle}` },
          source: 'huggingface',
        }),
      );
    }

    await replaceProviderFacts(supabase, userId, 'huggingface', factRows);

    const summary = `Connected @${handle} (${spaces.length} Spaces, ${models.length} models)`;
    await upsertPublicConnection(
      supabase,
      userId,
      'huggingface',
      handle,
      summary,
    );

    return {
      provider: 'huggingface',
      handle,
      ok: true,
      importedCount: factRows.length,
      summary,
    };
  } catch (err) {
    return {
      provider: 'huggingface',
      handle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: err instanceof Error ? err.message : 'Hugging Face sync failed.',
    };
  }
}

export async function syncKaggleProfile(
  supabase: SupabaseClient,
  userId: string,
  rawHandle: string,
): Promise<PublicSyncResult> {
  const handle =
    extractHandleFromUrl(rawHandle, 'kaggle.com') ||
    rawHandle.trim().replace(/^@/, '');

  if (!handle) {
    return {
      provider: 'kaggle',
      handle: rawHandle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: 'Enter a valid Kaggle username.',
    };
  }

  try {
    const profileUrl = `https://www.kaggle.com/${encodeURIComponent(handle)}`;
    const checkRes = await fetch(profileUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 WRESUME-App' },
    });
    if (checkRes.status === 404) {
      throw new Error(`Kaggle profile "${handle}" not found.`);
    }

    const factRows = [
      makeConnectorFact(userId, 400, {
        fact_type: 'achievement',
        title: `Kaggle Profile Connected (@${handle})`,
        organization: 'Kaggle',
        subtitle: 'Data Science Notebooks & Competitions',
        metadata: { link: profileUrl },
        source: 'kaggle',
      }),
    ];

    await replaceProviderFacts(supabase, userId, 'kaggle', factRows);

    const summary = `Verified kaggle.com/${handle}`;
    await upsertPublicConnection(supabase, userId, 'kaggle', handle, summary);

    return {
      provider: 'kaggle',
      handle,
      ok: true,
      importedCount: factRows.length,
      summary,
    };
  } catch (err) {
    return {
      provider: 'kaggle',
      handle,
      ok: false,
      importedCount: 0,
      summary: '',
      error: err instanceof Error ? err.message : 'Kaggle sync failed.',
    };
  }
}
