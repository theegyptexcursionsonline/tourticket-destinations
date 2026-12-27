'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';

export type LinkRequest = 'idle' | 'sending' | 'sent' | 'confirmed' | 'rateLimited' | 'notSent';

/** Asks for a confirmation link to the address of the signed-in account. */
export function useConfirmationLink() {
  const { token } = useAuth();
  const locale = useLocale();
  const [state, setState] = useState<LinkRequest>('idle');

  const request = async () => {
    if (state === 'sending') return;
    setState('sending');
    try {
      const response = await fetch('/api/auth/confirm-email/request', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.success) setState(body.confirmed ? 'confirmed' : 'sent');
      else setState(response.status === 429 ? 'rateLimited' : 'notSent');
    } catch {
      setState('notSent');
    }
  };

  return { state, request };
}
