import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import {
  extractEmailAddress,
  isNoReplyEmail,
  refreshGmailTokenIfNeeded,
  sendGmailMessage,
  type GoogleTokens,
} from '@/lib/gmail/client';
import { decryptJson, encryptJson, type EncryptedPayload } from '@/lib/security/crypto';

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;
  const body = (await request.json()) as {
    emailId?: string;
    connectionId?: string;
    recipient?: string;
    subject?: string;
    body?: string;
  };

  if (!body.emailId || !body.connectionId || !body.recipient?.trim()) {
    return NextResponse.json(
      { error: 'emailId, connectionId, and recipient email are required.' },
      { status: 400 },
    );
  }

  const cleanRecipient = extractEmailAddress(body.recipient);
  if (!cleanRecipient || isNoReplyEmail(cleanRecipient)) {
    return NextResponse.json(
      {
        error:
          'Cannot send to a noreply/automated address. Enter a real HR or recruiting email first.',
      },
      { status: 400 },
    );
  }

  const [emailRes, connRes] = await Promise.all([
    supabase
      .from('emails')
      .select('*')
      .eq('id', body.emailId)
      .eq('user_id', user.id)
      .maybeSingle(),
    supabase
      .from('connections')
      .select('*')
      .eq('id', body.connectionId)
      .eq('user_id', user.id)
      .eq('provider', 'gmail')
      .maybeSingle(),
  ]);

  if (!emailRes.data) {
    return NextResponse.json({ error: 'Draft not found.' }, { status: 404 });
  }
  if (!connRes.data) {
    return NextResponse.json(
      { error: 'Gmail connection not found.' },
      { status: 404 },
    );
  }

  try {
    const decrypted = decryptJson<GoogleTokens>(
      connRes.data.encrypted_tokens as EncryptedPayload,
    );
    const { tokens, refreshed } = await refreshGmailTokenIfNeeded(decrypted);
    if (refreshed) {
      await supabase
        .from('connections')
        .update({ encrypted_tokens: encryptJson(tokens) })
        .eq('id', connRes.data.id)
        .eq('user_id', user.id);
    }

    const finalSubject = body.subject?.trim() || emailRes.data.subject;
    const finalBody = body.body?.trim() || emailRes.data.body;

    await sendGmailMessage(tokens.access_token, {
      to: cleanRecipient,
      subject: finalSubject,
      body: finalBody,
    });

    const { data: updated } = await supabase
      .from('emails')
      .update({
        recipient: cleanRecipient,
        subject: finalSubject,
        body: finalBody,
        status: 'sent',
        sent_at: new Date().toISOString(),
      })
      .eq('id', emailRes.data.id)
      .eq('user_id', user.id)
      .select()
      .single();

    return NextResponse.json({ email: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to send email.' },
      { status: 400 },
    );
  }
}
