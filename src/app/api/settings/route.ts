import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { ensureUserBootstrap } from '@/lib/supabase/bootstrap';

export async function GET() {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  await ensureUserBootstrap(supabase, user);

  const [profileRes, settingsRes, connectionsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('full_name, email')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('settings')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('connections')
      .select('id, provider, status, account_label, last_synced_at')
      .eq('user_id', user.id),
  ]);

  if (profileRes.error || settingsRes.error || connectionsRes.error) {
    return NextResponse.json(
      {
        error:
          profileRes.error?.message ??
          settingsRes.error?.message ??
          connectionsRes.error?.message,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    account: {
      email: user.email ?? profileRes.data?.email ?? '',
      fullName: profileRes.data?.full_name ?? '',
    },
    settings: settingsRes.data,
    connections: connectionsRes.data ?? [],
  });
}

export async function PUT(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    ask_before_sending?: boolean;
    send_from_own_gmail?: boolean;
    nudge_after_days?: number;
    preferred_ai_provider?: 'gemini' | 'groq';
    onboarding_completed?: boolean;
  };

  const patch: Record<string, unknown> = { user_id: user.id };
  if (typeof body.ask_before_sending === 'boolean') {
    patch.ask_before_sending = body.ask_before_sending;
  }
  if (typeof body.send_from_own_gmail === 'boolean') {
    patch.send_from_own_gmail = body.send_from_own_gmail;
  }
  if (typeof body.nudge_after_days === 'number') {
    patch.nudge_after_days = body.nudge_after_days;
  }
  if (
    body.preferred_ai_provider === 'gemini' ||
    body.preferred_ai_provider === 'groq'
  ) {
    patch.preferred_ai_provider = body.preferred_ai_provider;
  }
  if (typeof body.onboarding_completed === 'boolean') {
    patch.onboarding_completed = body.onboarding_completed;
  }

  const { data, error } = await supabase
    .from('settings')
    .upsert(patch, { onConflict: 'user_id' })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ settings: data });
}
