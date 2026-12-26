import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/dbConnect';
import User from '@/lib/models/user';
import { authenticateCustomerSession } from '@/lib/auth/customerSession';
import bcrypt from 'bcryptjs';
import { signToken } from '@/lib/jwt';
import { sessionsValidFromNow, withoutOpenResetLinks } from '@/lib/auth/sessionValidity';

export async function POST(request: NextRequest) {
  try {
    await dbConnect();

    // Only a customer session for an active customer account may change it
    const authentication = await authenticateCustomerSession(request);
    if (!authentication.success) {
      return NextResponse.json({ error: authentication.error }, { status: authentication.statusCode });
    }
    const userId = String(authentication.user._id);

    // Firebase users should change password through Firebase, not here
    if (authentication.user.authProvider === 'firebase' || authentication.user.authProvider === 'google') {
      return NextResponse.json({
        error: 'Password changes for Firebase/Google users must be done through Firebase. Please use the "Forgot Password" option on the login page.',
        firebaseUser: true
      }, { status: 400 });
    }

    // Find user with password field (it's excluded by default)
    const user = await User.findById(userId).select('+password');

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Parse request body
    const body = await request.json();
    const { currentPassword, newPassword } = body;

    // Validation
    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: 'Current password and new password are required' }, { status: 400 });
    }

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return NextResponse.json({ error: 'Invalid data provided' }, { status: 400 });
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'New password must be at least 8 characters long' }, { status: 400 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json({ error: 'New password must be different from current password' }, { status: 400 });
    }

    // Verify current password
    const isCurrentPasswordValid = Boolean(user.password)
      && await bcrypt.compare(currentPassword, user.password as string);

    if (!isCurrentPasswordValid) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
    }

    // Hash new password
    const saltRounds = 12; // Higher than the default 10 for better security
    const hashedNewPassword = await bcrypt.hash(newPassword, saltRounds);

    // Update password in database
    // Whoever else is signed in with the old password is signed out, on every
    // site and in the app. The old hash in the filter lets only one of two
    // changes made at the same moment through.
    const changed = await User.updateOne(
      { _id: userId, password: user.password },
      {
        $set: { password: hashedNewPassword, sessionsValidFrom: sessionsValidFromNow() },
        $unset: withoutOpenResetLinks,
      },
      { runValidators: true }
    );
    if (changed.matchedCount !== 1) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
    }

    // This device may go on: its new session is issued after the cut-off.
    const token = await signToken({
      sub: userId,
      email: user.email,
      given_name: user.firstName,
      family_name: user.lastName,
      role: user.role,
      scope: 'customer',
    });

    return NextResponse.json({
      success: true,
      message: 'Password changed successfully',
      token,
    });

  } catch (error) {
    console.error('Password change error:', error);
    
    if (error instanceof Error) {
      if (error.name === 'ValidationError') {
        return NextResponse.json({ error: 'Invalid data provided' }, { status: 400 });
      }
      
      if (error.name === 'CastError') {
        return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
      }
    }

    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}