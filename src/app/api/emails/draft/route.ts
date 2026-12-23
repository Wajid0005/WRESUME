import { NextResponse } from 'next/server';
import { getApiUser } from '@/lib/supabase/server';
import { runFollowUpEmailAgent } from '@/lib/ai/agents';
import {
  extractEmailAddress,
  findRecruiterEmailInGmail,
  isNoReplyEmail,
  refreshGmailTokenIfNeeded,
  type GoogleTokens,
} from '@/lib/gmail/client';
import {
  decryptJson,
  encryptJson,
  type EncryptedPayload,
} from '@/lib/security/crypto';

export async function POST(request: Request) {
  const auth = await getApiUser();
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { supabase, user } = auth;

  try {
    const body = (await request.json()) as {
      jobId?: string;
      recipient?: string;
    };

    if (!body.jobId) {
      return NextResponse.json(
        { error: 'jobId is required.' },
        { status: 400 },
      );
    }

    let resolvedRecipient = extractEmailAddress(body.recipient ?? '');
    if (resolvedRecipient && isNoReplyEmail(resolvedRecipient)) {
      resolvedRecipient = '';
    }

    // Check job's stored contact_email and search connected Gmail for a real human/recruiter address if missing or noreply
    const { data: jobRow } = await supabase
      .from('jobs')
      .select('id, company, contact_email')
      .eq('id', body.jobId)
      .eq('user_id', user.id)
      .maybeSingle();

    const storedContact = extractEmailAddress(jobRow?.contact_email ?? '');
    if (!resolvedRecipient && storedContact && !isNoReplyEmail(storedContact)) {
      resolvedRecipient = storedContact;
    }

    if (!resolvedRecipient && jobRow?.company?.trim()) {
      const { data: connections } = await supabase
        .from('connections')
        .select('id, encrypted_tokens')
        .eq('user_id', user.id)
        .eq('provider', 'gmail')
        .eq('status', 'connected');

      for (const conn of connections ?? []) {
        try {
          const decrypted = decryptJson<GoogleTokens>(
            conn.encrypted_tokens as EncryptedPayload,
          );
          const { tokens, refreshed } = await refreshGmailTokenIfNeeded(decrypted);
          if (refreshed) {
            await supabase
              .from('connections')
              .update({ encrypted_tokens: encryptJson(tokens) })
              .eq('id', conn.id)
              .eq('user_id', user.id);
          }

          const found = await findRecruiterEmailInGmail(
            tokens.access_token,
            jobRow.company,
          );
          if (found && !isNoReplyEmail(found)) {
            resolvedRecipient = found;
            await supabase
              .from('jobs')
              .update({ contact_email: found })
              .eq('id', jobRow.id)
              .eq('user_id', user.id);
            break;
          }
        } catch {
          // Continue checking remaining connected Gmail accounts
        }
      }
    }

    const result = await runFollowUpEmailAgent(supabase, user.id, {
      jobId: body.jobId,
      recipient: resolvedRecipient,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Draft failed.' },
      { status: 400 },
    );
  }
}
