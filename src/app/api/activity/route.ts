import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { buildUnifiedActivityCalendar } from '@/lib/calendar/unifiedActivity';

export async function GET(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const refreshPublic = searchParams.get('refresh') === '1';

  try {
    const summary = await buildUnifiedActivityCalendar(
      auth.supabase,
      auth.user.id,
      { refreshPublic },
    );
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Could not compute activity calendar.',
      },
      { status: 500 },
    );
  }
}
