import React, { useEffect, useRef, useState } from 'react';
import { Crown, Send, X } from 'lucide-react';
import { DirectMessage, NickColorKey } from '../types/talkstage';
import { NICK_COLOR_CLASSES } from '../data/mockData';

export interface ActiveDmTarget {
  id: string;
  nickname: string;
  initials: string;
  nickColor: NickColorKey;
  isVip: boolean;
  isOnline: boolean;
  subtitle?: string;
}

interface DirectMessageDrawerProps {
  target: ActiveDmTarget | null;
  messages: DirectMessage[];
  currentUserId: string;
  onSendMessage: (targetId: string, text: string) => void;
  onClose: () => void;
}

export const DirectMessageDrawer: React.FC<DirectMessageDrawerProps> = ({
  target,
  messages,
  currentUserId,
  onSendMessage,
  onClose,
}) => {
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, target]);

  if (!target) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(target.id, trimmed);
    setDraft('');
  };

  return (
    <div
      role="dialog"
      aria-label={`Private message with ${target.nickname}`}
      className="fixed bottom-4 right-4 z-50 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#131823] shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#171D2B] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-display text-xs font-bold flex items-center justify-center shrink-0">
            {target.initials}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1">
              {target.isVip && <Crown className="w-3 h-3 text-amber-500 shrink-0" />}
              <span className={`text-xs font-semibold truncate ${NICK_COLOR_CLASSES[target.nickColor]}`}>
                {target.nickname}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {target.isOnline ? target.subtitle || 'Online' : 'Offline — message queued'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close private message"
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="h-64 overflow-y-auto px-3.5 py-3 space-y-2.5 bg-white dark:bg-[#111621]"
      >
        {messages.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300 text-center py-10">
            Start a private conversation with {target.nickname}.
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === currentUserId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-1.5 text-xs leading-relaxed ${
                    isMine
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-[#1C2436] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="mt-1 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                  {msg.timestamp}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151B27] flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Message ${target.nickname}...`}
          className="flex-1 h-8 px-2.5 text-xs rounded-md bg-white dark:bg-[#0F1523] border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 caret-blue-600 dark:caret-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send private message"
          className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-medium inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </div>
  );
};
