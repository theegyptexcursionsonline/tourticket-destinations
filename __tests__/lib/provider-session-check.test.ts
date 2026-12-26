/** @jest-environment node */
const mockVerifyIdToken = jest.fn();
jest.mock('firebase-admin', () => ({ apps: [{}], auth: () => ({ verifyIdToken: mockVerifyIdToken }) }));

import { verifyFirebaseToken } from '@/lib/firebase/admin';

describe('the outside sign-in provider', () => {
  it('is asked whether the password changed or the account was disabled since', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'u1', email: 'guest@example.test', email_verified: true, auth_time: 1700, iat: 5000 });
    await expect(verifyFirebaseToken('t')).resolves.toMatchObject({ success: true, uid: 'u1', signedInAt: 1700 });
    expect(mockVerifyIdToken).toHaveBeenCalledWith('t', true);
  });

  it.each(['auth/id-token-revoked', 'auth/user-disabled', 'auth/internal-error'])('refuses the sign-in on %s', async (code) => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockVerifyIdToken.mockRejectedValue(Object.assign(new Error(code), { code }));
    await expect(verifyFirebaseToken('t')).resolves.toEqual({ success: false, error: code });
    quiet.mockRestore();
  });
});
