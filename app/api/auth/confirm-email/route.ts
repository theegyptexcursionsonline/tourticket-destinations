import { NextRequest, NextResponse } from 'next/server';
import { authenticateCustomerSession } from '@/lib/auth/customerSession';
import { customerAccountsPausedResponse } from '@/lib/auth/customerAccountsPaused';
import { CONFIRMATION_TOKEN, confirmationHash, WITHOUT_CONFIRMATION } from '@/lib/auth/emailConfirmation';
import User from '@/lib/models/user';
import { guardPublicAction } from '@/lib/security/guardPublicAction';

const answer = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Confirms the address of the signed-in account with the link mailed to it. An
 * expired, used, invented or somebody else's link all get the same answer.
 */
export async function POST(request: NextRequest) {
  const paused = customerAccountsPausedResponse();
  if (paused) return paused;

  const authentication = await authenticateCustomerSession(request);
  if (!authentication.success) return answer({ success: false, code: 'SIGN_IN' }, 401);
  const { user } = authentication;
  // Pressing the link twice is not a fault: the person is signed in to a confirmed account.
  if (user.emailVerified === true) return answer({ success: true });

  const limited = await guardPublicAction(request, 'confirm-email', {
    perVisitor: 30, minutes: 10, subject: String(user._id), perSubject: 10,
  });
  if (limited) return limited;

  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  const token = typeof body?.token === 'string' ? body.token : '';
  if (!CONFIRMATION_TOKEN.test(token)) return answer({ success: false, code: 'LINK_INVALID' }, 400);

  // Checked and used up in one step, so one link works once however often it is sent.
  const confirmed = await User.findOneAndUpdate(
    {
      _id: user._id,
      email: user.email,
      isActive: { $ne: false },
      emailConfirmTokenHash: confirmationHash(token, user.email),
      emailConfirmExpires: { $gt: new Date() },
    },
    { $set: { emailVerified: true }, $unset: WITHOUT_CONFIRMATION },
  );
  if (confirmed) return answer({ success: true });
  // Two presses at the same moment: the other one has just confirmed it.
  const now = await User.findById(user._id).select('emailVerified').lean<{ emailVerified?: boolean } | null>();
  return now?.emailVerified === true ? answer({ success: true }) : answer({ success: false, code: 'LINK_INVALID' }, 400);
}
