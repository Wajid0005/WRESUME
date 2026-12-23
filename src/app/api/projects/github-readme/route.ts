import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { readPreferredProvider } from '@/lib/ai/tools';
import {
  getGitHubAccessToken,
  getGitHubWriteStatus,
  saveGitHubAccessToken,
} from '@/lib/github/repoTokens';
import {
  parseGitHubRepoUrl,
  pushGitHubReadme,
  runJevRepoAudit,
} from '@/lib/jev/repoAudit';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const writeStatus = await getGitHubWriteStatus(auth.supabase, auth.user.id);
  return NextResponse.json({ writeStatus });
}

async function ensureProjectRow(
  supabase: NonNullable<Awaited<ReturnType<typeof getApiUser>>>['supabase'],
  userId: string,
  params: { projectId?: string | null; title?: string; repoUrl?: string },
): Promise<string> {
  if (params.projectId) {
    return params.projectId;
  }

  const name = params.title?.trim() || 'GitHub Project';
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const { data: existing } = await supabase
    .from('projects')
    .select('id')
    .eq('user_id', userId)
    .ilike('name', name)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    if (params.repoUrl?.trim()) {
      await supabase
        .from('projects')
        .update({ repo_url: params.repoUrl.trim() })
        .eq('id', existing.id)
        .eq('user_id', userId);
    }
    return existing.id;
  }

  const { data: inserted, error } = await supabase
    .from('projects')
    .insert({
      user_id: userId,
      name,
      slug,
      repo_url: params.repoUrl?.trim() ?? '',
      status: 'active',
      progress: 50,
    })
    .select('id')
    .single();

  if (error || !inserted?.id) {
    throw new Error(error?.message ?? 'Could not create project record.');
  }
  return inserted.id;
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    action?: 'save_token' | 'audit' | 'save_draft' | 'push';
    token?: string;
    projectId?: string | null;
    title?: string;
    repoUrl?: string;
    readmeDraft?: string;
    commitMessage?: string;
  };

  try {
    if (body.action === 'save_token') {
      const writeStatus = await saveGitHubAccessToken(
        supabase,
        user.id,
        body.token ?? '',
      );
      return NextResponse.json({ ok: true, writeStatus });
    }

    if (body.action === 'save_draft') {
      const targetId = await ensureProjectRow(supabase, user.id, body);
      const { error } = await supabase
        .from('projects')
        .update({
          readme_draft: body.readmeDraft ?? '',
          ...(body.repoUrl?.trim() ? { repo_url: body.repoUrl.trim() } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId)
        .eq('user_id', user.id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ ok: true, projectId: targetId });
    }

    const parsed = parseGitHubRepoUrl(body.repoUrl ?? '');
    if (!parsed) {
      return NextResponse.json(
        {
          error:
            'Enter a valid GitHub repo URL (e.g. https://github.com/Wajid0005/repo-name).',
        },
        { status: 400 },
      );
    }

    if (body.action === 'audit') {
      const [token, preferredProvider, writeStatus] = await Promise.all([
        getGitHubAccessToken(supabase, user.id),
        readPreferredProvider(supabase, user.id),
        getGitHubWriteStatus(supabase, user.id),
      ]);

      const audit = await runJevRepoAudit({
        owner: parsed.owner,
        repo: parsed.repo,
        token,
        preferredProvider,
      });

      const targetId = await ensureProjectRow(supabase, user.id, {
        projectId: body.projectId,
        title: body.title || parsed.repo,
        repoUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
      });

      const nowIso = new Date().toISOString();
      await supabase
        .from('projects')
        .update({
          repo_url: `https://github.com/${parsed.owner}/${parsed.repo}`,
          readme_draft: audit.honestReadme,
          progress: Math.max(10, Math.min(100, audit.completionScore)),
          last_synced_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', targetId)
        .eq('user_id', user.id);

      await supabase.from('project_events').insert({
        user_id: user.id,
        project_id: targetId,
        source: 'jev_repo_audit',
        title: `README ${audit.readmeStatus} (${audit.readmeScore}/100) · ${audit.completionScore}% complete`,
        detail: audit,
        occurred_at: nowIso,
      });

      return NextResponse.json({
        ok: true,
        projectId: targetId,
        audit,
        writeStatus,
      });
    }

    if (body.action === 'push') {
      const content = body.readmeDraft?.trim();
      if (!content) {
        return NextResponse.json(
          { error: 'README content cannot be empty before pushing.' },
          { status: 400 },
        );
      }

      const [token, writeStatus] = await Promise.all([
        getGitHubAccessToken(supabase, user.id),
        getGitHubWriteStatus(supabase, user.id),
      ]);

      if (!token) {
        return NextResponse.json(
          {
            error:
              'GitHub write access needed. Paste a GitHub token below or connect GitHub OAuth to push README.md.',
            needsWriteToken: true,
            writeStatus,
          },
          { status: 401 },
        );
      }

      const targetId = await ensureProjectRow(supabase, user.id, {
        projectId: body.projectId,
        title: body.title || parsed.repo,
        repoUrl: `https://github.com/${parsed.owner}/${parsed.repo}`,
      });

      const pushed = await pushGitHubReadme({
        owner: parsed.owner,
        repo: parsed.repo,
        token,
        content: body.readmeDraft ?? content,
        commitMessage: body.commitMessage,
      });

      const nowIso = new Date().toISOString();
      await Promise.all([
        supabase
          .from('projects')
          .update({
            readme_draft: body.readmeDraft ?? content,
            last_synced_at: nowIso,
            updated_at: nowIso,
          })
          .eq('id', targetId)
          .eq('user_id', user.id),
        supabase.from('project_events').insert({
          user_id: user.id,
          project_id: targetId,
          source: 'github_push',
          title: pushed.created
            ? 'Created README.md on GitHub'
            : 'Updated README.md on GitHub',
          detail: pushed,
          occurred_at: nowIso,
        }),
      ]);

      return NextResponse.json({
        ok: true,
        projectId: targetId,
        ...pushed,
        writeStatus,
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unable to process GitHub README action.',
      },
      { status: 500 },
    );
  }
}
