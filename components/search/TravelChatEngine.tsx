'use client';

import { useEffect } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type { TravelChatState } from '@/hooks/useTravelChat';
import { AGENT_ID, ALGOLIA_APP_ID, ALGOLIA_SEARCH_KEY } from '@/lib/search/publicSearch';

/** Holds the conversation with the travel assistant and reports it to `useTravelChat`. Draws nothing. */
export default function TravelChatEngine({ onChange }: { onChange: (state: TravelChatState) => void }) {
  const { messages, sendMessage, status, stop } = useChat({
    transport: new DefaultChatTransport({
      api: `https://${ALGOLIA_APP_ID}.algolia.net/agent-studio/1/agents/${AGENT_ID}/completions?stream=true&compatibilityMode=ai-sdk-5`,
      headers: {
        'x-algolia-application-id': ALGOLIA_APP_ID,
        'x-algolia-api-key': ALGOLIA_SEARCH_KEY,
      },
    }),
  });

  useEffect(() => {
    onChange({ messages, status, sendMessage, stop });
  }, [messages, status, sendMessage, stop, onChange]);

  return null;
}
