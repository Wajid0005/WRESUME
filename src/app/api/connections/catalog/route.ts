import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { readFacts } from '@/lib/ai/tools';
import { mapDatabaseToVault } from '@/lib/facts/mapper';
import {
  detectUserTrack,
  FREE_CONNECTOR_CATALOG,
  inferHandlesFromLinks,
} from '@/lib/connectors/catalog';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const [{ profile, facts }, connRes] = await Promise.all([
    readFacts(supabase, user.id),
    supabase
      .from('connections')
      .select('id, provider, status, account_label, scopes, last_synced_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true }),
  ]);

  if (connRes.error) {
    return NextResponse.json({ error: connRes.error.message }, { status: 500 });
  }

  const vault = mapDatabaseToVault(profile, facts);
  const track = detectUserTrack(vault);
  const suggestedHandles = inferHandlesFromLinks(vault.basics.links);

  return NextResponse.json({
    track,
    catalog: FREE_CONNECTOR_CATALOG,
    connections: connRes.data ?? [],
    suggestedHandles,
    oauthConfigured: {
      gmail: Boolean(process.env.GOOGLE_CLIENT_ID?.trim()),
      google_drive: Boolean(process.env.GOOGLE_CLIENT_ID?.trim()),
      google_calendar: Boolean(process.env.GOOGLE_CLIENT_ID?.trim()),
      github: Boolean(
        process.env.GITHUB_CLIENT_ID?.trim() &&
          process.env.GITHUB_CLIENT_SECRET?.trim(),
      ),
      notion: Boolean(
        process.env.NOTION_CLIENT_ID?.trim() &&
          process.env.NOTION_CLIENT_SECRET?.trim(),
      ),
      figma: Boolean(
        process.env.FIGMA_CLIENT_ID?.trim() &&
          process.env.FIGMA_CLIENT_SECRET?.trim(),
      ),
    },
  });
}
