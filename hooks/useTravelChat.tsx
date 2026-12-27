'use client';

import { useCallback, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { UIMessage } from 'ai';

export interface TravelChatState {
  messages: UIMessage[];
  status: 'submitted' | 'streaming' | 'ready' | 'error';
  sendMessage: (message: { text: string }) => unknown;
  stop: () => unknown;
}

const NOT_STARTED = { messages: [] as UIMessage[], status: 'ready' as TravelChatState['status'] };

/** Stands in when the assistant's code cannot be fetched: the wait ends instead of spinning on. */
function UnreachableEngine({ onChange }: { onChange: (state: TravelChatState) => void }) {
  const told = useRef(false);
  if (!told.current) {
    told.current = true;
    queueMicrotask(() => onChange({ messages: [], status: 'error', sendMessage: () => undefined, stop: () => undefined }));
  }
  return null;
}

const TravelChatEngine = dynamic(
  () => import('@/components/search/TravelChatEngine').then((m) => m.default).catch(() => UnreachableEngine),
  { ssr: false },
);

/**
 * The travel assistant, fetched when a guest first opens it. Render `engine` anywhere in the
 * component. A question asked while the code is on its way is kept and sent once it is there.
 */
export function useTravelChat(open: boolean) {
  const [started, setStarted] = useState(false);
  const [chat, setChat] = useState(NOT_STARTED);
  const live = useRef<TravelChatState | null>(null);
  const waiting = useRef<{ text: string }[]>([]);

  if (open && !started) setStarted(true);

  const onChange = useCallback((state: TravelChatState) => {
    live.current = state;
    setChat({ messages: state.messages, status: state.status });
    waiting.current.splice(0).forEach((message) => state.sendMessage(message));
  }, []);

  const sendMessage = useCallback((message: { text: string }) => {
    if (live.current) return void live.current.sendMessage(message);
    waiting.current.push(message);
    setStarted(true);
    setChat((now) => ({ ...now, status: 'submitted' }));
  }, []);

  const stop = useCallback(() => void live.current?.stop(), []);

  return { ...chat, sendMessage, stop, engine: started ? <TravelChatEngine onChange={onChange} /> : null };
}
