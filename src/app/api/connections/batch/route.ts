import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import {
  syncGitHubProfile,
  syncHuggingFaceProfile,
  syncKaggleProfile,
  syncLeetCodeProfile,
} from '@/lib/connectors/syncPublic';
import {
  syncConnectedGoogleExtras,
  syncFigmaWorkspace,
  syncNotionWorkspace,
} from '@/lib/connectors/syncWorkspaceApps';

interface BatchAppInput {
  provider:
    | 'github'
    | 'leetcode'
    | 'kaggle'
    | 'huggingface'
    | 'notion'
    | 'figma'
    | 'google_drive'
    | 'google_calendar';
  handle?: string;
}

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as { apps?: BatchAppInput[] };
  const requested = body.apps ?? [];

  if (requested.length === 0) {
    return NextResponse.json(
      { error: 'Select at least one app to connect.' },
      { status: 400 },
    );
  }

  const { supabase, user } = auth;
  const tasks: Promise<{
    provider: string;
    ok: boolean;
    importedCount: number;
    summary: string;
    error?: string;
  }>[] = [];

  for (const app of requested) {
    const val = app.handle?.trim() ?? '';
    if (app.provider === 'github' && val) {
      tasks.push(syncGitHubProfile(supabase, user.id, val));
    } else if (app.provider === 'leetcode' && val) {
      tasks.push(syncLeetCodeProfile(supabase, user.id, val));
    } else if (app.provider === 'huggingface' && val) {
      tasks.push(syncHuggingFaceProfile(supabase, user.id, val));
    } else if (app.provider === 'kaggle' && val) {
      tasks.push(syncKaggleProfile(supabase, user.id, val));
    } else if (app.provider === 'notion') {
      tasks.push(syncNotionWorkspace(supabase, user.id, val || undefined));
    } else if (app.provider === 'figma') {
      tasks.push(syncFigmaWorkspace(supabase, user.id, val || undefined));
    }
  }

  const wantGoogleExtras = requested.some(
    (a) => a.provider === 'google_drive' || a.provider === 'google_calendar',
  );

  const [directResults, googleResults] = await Promise.all([
    Promise.all(tasks),
    wantGoogleExtras
      ? syncConnectedGoogleExtras(supabase, user.id)
      : Promise.resolve([]),
  ]);

  const results = [...directResults, ...googleResults];
  const totalImported = results.reduce(
    (sum, item) => sum + (item.ok ? item.importedCount : 0),
    0,
  );

  return NextResponse.json({
    results,
    totalImported,
  });
}
