'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Send,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { isTeamRole, resolveUserPermissions, resolveUserRole } from '@/lib/rbac';
import { TOLAND_WHATSAPP_WA_ME } from '@/lib/brand-config';

interface WaMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  phone: string;
  body: string;
  status?: string | null;
  created_at: string;
}

interface WaThread {
  phoneKey: string;
  displayPhone: string;
  rawPhone: string;
  lastMessage: WaMessage;
  messages: WaMessage[];
  inboundCount: number;
}

function normalizePhoneKey(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function formatDisplayPhone(phoneKey: string): string {
  if (phoneKey.length === 10) {
    return `+91 ${phoneKey.slice(0, 5)} ${phoneKey.slice(5)}`;
  }
  return phoneKey ? `+${phoneKey}` : 'Customer';
}

function formatMsgTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function WhatsAppIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M16.004 3.2c-7.07 0-12.8 5.73-12.8 12.8 0 2.256.592 4.46 1.716 6.404L3.1 29.05l6.816-1.788A12.74 12.74 0 0 0 16.004 28.8c7.07 0 12.8-5.73 12.8-12.8s-5.73-12.8-12.8-12.8Zm7.468 18.08c-.312.88-1.82 1.688-2.516 1.792-.644.096-1.46.136-2.356-.148-.544-.172-1.244-.404-2.14-.792-3.764-1.624-6.224-5.412-6.412-5.66-.188-.252-1.532-2.04-1.532-3.892 0-1.852.972-2.764 1.316-3.14.344-.376.752-.472 1.004-.472.252 0 .504.004.724.012.232.012.544-.088.852.648.312.752 1.064 2.604 1.156 2.792.096.188.16.408.032.66-.128.252-.192.408-.376.628-.188.22-.396.492-.564.66-.188.188-.384.392-.164.768.22.376.976 1.612 2.096 2.612 1.44 1.284 2.656 1.684 3.032 1.872.376.188.596.156.816-.096.22-.252.94-1.096 1.192-1.472.252-.376.504-.312.848-.188.344.128 2.196 1.036 2.572 1.224.376.188.628.284.72.44.092.156.092.908-.22 1.788Z" />
    </svg>
  );
}

export function FloatingWhatsAppConcierge() {
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);

  const [isAdmin, setIsAdmin] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activePhoneKey, setActivePhoneKey] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    const evaluateUser = (user: any) => {
      if (!mounted) return;
      if (user) {
        const team =
          isTeamRole(resolveUserRole(user)) &&
          resolveUserPermissions(user).length > 0;
        setIsAdmin(team);
      } else {
        setIsAdmin(false);
        setIsOpen(false);
      }
    };

    supabase.auth.getUser().then(({ data }) => evaluateUser(data?.user));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      evaluateUser(session?.user || null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const fetchInbox = useCallback(async (silent = false) => {
    if (!isAdmin) return;
    if (!silent) setLoadingMsgs(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/whatsapp/messages', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load WhatsApp inbox');
      }
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch (err: any) {
      if (!silent) {
        setErrorMsg(err?.message || 'Failed to load messages');
      }
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !isOpen) return;
    fetchInbox(false);
    const interval = setInterval(() => fetchInbox(true), 12000);
    return () => clearInterval(interval);
  }, [isAdmin, isOpen, fetchInbox]);

  const threads = useMemo<WaThread[]>(() => {
    const map = new Map<string, WaMessage[]>();
    for (const msg of messages) {
      const key = normalizePhoneKey(msg.phone);
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(msg);
    }

    const list: WaThread[] = [];
    map.forEach((msgs, phoneKey) => {
      const sortedAsc = [...msgs].sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      const lastMessage = sortedAsc[sortedAsc.length - 1];
      const inboundCount = sortedAsc.filter(
        (m) => m.direction === 'inbound'
      ).length;
      list.push({
        phoneKey,
        displayPhone: formatDisplayPhone(phoneKey),
        rawPhone: lastMessage.phone,
        lastMessage,
        messages: sortedAsc,
        inboundCount,
      });
    });

    list.sort(
      (a, b) =>
        new Date(b.lastMessage.created_at).getTime() -
        new Date(a.lastMessage.created_at).getTime()
    );
    return list;
  }, [messages]);

  const filteredThreads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.phoneKey.includes(q.replace(/\D/g, '') || q) ||
        t.displayPhone.toLowerCase().includes(q) ||
        t.lastMessage.body?.toLowerCase().includes(q)
    );
  }, [threads, searchTerm]);

  const activeThread = useMemo(
    () => threads.find((t) => t.phoneKey === activePhoneKey) || null,
    [threads, activePhoneKey]
  );

  useEffect(() => {
    if (activePhoneKey && isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activePhoneKey, activeThread?.messages.length, isOpen]);

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetPhone = activeThread?.phoneKey || activePhoneKey;
    const text = replyText.trim();
    if (!targetPhone || !text || sending) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: targetPhone,
          message: text,
          priority: 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to send reply');
      }
      setReplyText('');
      if (data.message) {
        setMessages((prev) => [data.message, ...prev]);
      } else {
        await fetchInbox(true);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send reply');
    } finally {
      setSending(false);
    }
  };

  // Hide on checkout or full-page admin whatsapp inbox
  if (
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/admin/whatsapp')
  ) {
    return null;
  }

  // On other /admin pages, show only when admin is logged in
  if (pathname.startsWith('/admin') && !isAdmin) {
    return null;
  }

  const isProductDetail =
    pathname.startsWith('/products/') && pathname !== '/products';

  const handleWidgetClick = () => {
    if (isAdmin) {
      setIsOpen((prev) => !prev);
      return;
    }
    const text = encodeURIComponent(
      'Namaste TOLAND Team! Mujhe aapke products / order ke baare me jaankari chahiye.'
    );
    window.open(`${TOLAND_WHATSAPP_WA_ME}?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const quickStartDigits = searchTerm.replace(/\D/g, '');
  const canStartNewChat =
    quickStartDigits.length >= 10 &&
    !threads.some((t) => t.phoneKey === quickStartDigits.slice(-10));

  return (
    <div
      className={`fixed right-3 sm:right-6 z-40 flex flex-col items-end transition-all ${
        isProductDetail ? 'bottom-32 sm:bottom-6' : 'bottom-16 sm:bottom-6'
      }`}
    >
      {/* Admin WhatsApp-Style Floating Inbox & Reply Popup */}
      {isAdmin && isOpen && (
        <div className="mb-3 w-[calc(100vw-24px)] max-w-sm sm:w-[370px] h-[470px] max-h-[75vh] rounded-2xl bg-white border border-[#DCE7E0] shadow-2xl overflow-hidden flex flex-col animate-in fade-in slide-in-from-bottom-4 duration-200">
          {/* WhatsApp-Style Header */}
          <div className="bg-[#14532D] text-white px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {activePhoneKey ? (
                <button
                  type="button"
                  onClick={() => {
                    setActivePhoneKey(null);
                    setErrorMsg(null);
                  }}
                  className="p-1 rounded-lg hover:bg-white/15 transition-colors cursor-pointer shrink-0"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#25D366] flex items-center justify-center text-white shrink-0 shadow-sm">
                  <WhatsAppIcon className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-extrabold tracking-wide truncate">
                  {activePhoneKey
                    ? formatDisplayPhone(activePhoneKey)
                    : 'TOLAND WhatsApp Inbox'}
                </div>
                <div className="text-[10px] text-white/75 truncate">
                  {activePhoneKey
                    ? `${activeThread?.messages.length || 0} messages`
                    : `${threads.length} active conversations`}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => fetchInbox(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Refresh Inbox"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingMsgs ? 'animate-spin' : ''}`}
                />
              </button>
              <Link
                href="/admin/whatsapp"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                title="Open Full Admin Inbox"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close WhatsApp Inbox"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-1.5 bg-rose-50 border-b border-rose-200 text-[11px] font-semibold text-rose-700 shrink-0">
              {errorMsg}
            </div>
          )}

          {/* Body: Either Conversation List or Active Chat */}
          {!activePhoneKey ? (
            <div className="flex-1 flex flex-col min-h-0 bg-white">
              {/* Search Bar */}
              <div className="p-2.5 border-b border-[#EEF3EF] bg-[#F8FAF9] shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search phone or message..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#DCE7E0] bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#14532D]"
                  />
                </div>
              </div>

              {/* Threads List */}
              <div className="flex-1 overflow-y-auto divide-y divide-[#EEF3EF]">
                {canStartNewChat && (
                  <button
                    type="button"
                    onClick={() => setActivePhoneKey(quickStartDigits.slice(-10))}
                    className="w-full px-3.5 py-2.5 text-left bg-[#F0F7F2] hover:bg-[#E4F0E8] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-[#14532D]">
                      Message {formatDisplayPhone(quickStartDigits.slice(-10))}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#14532D] text-white">
                      New Chat
                    </span>
                  </button>
                )}

                {loadingMsgs && threads.length === 0 ? (
                  <div className="h-full flex items-center justify-center py-12">
                    <Loader2 className="w-6 h-6 text-[#14532D] animate-spin" />
                  </div>
                ) : filteredThreads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No WhatsApp conversations found.
                  </div>
                ) : (
                  filteredThreads.map((thread) => {
                    const isLastInbound =
                      thread.lastMessage.direction === 'inbound';
                    return (
                      <button
                        key={thread.phoneKey}
                        type="button"
                        onClick={() => setActivePhoneKey(thread.phoneKey)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[#F5F8F6] transition-colors flex items-center gap-3 cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-full bg-[#E8F3EC] text-[#14532D] border border-[#CFE0D5] flex items-center justify-center text-xs font-extrabold shrink-0">
                          {thread.phoneKey.slice(-2)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {thread.displayPhone}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatMsgTime(thread.lastMessage.created_at)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-[11px] text-slate-600 truncate">
                              {thread.lastMessage.direction === 'outbound' && (
                                <span className="text-[#14532D] font-semibold">
                                  You:{' '}
                                </span>
                              )}
                              {thread.lastMessage.body}
                            </p>
                            {isLastInbound && (
                              <span className="w-2 h-2 rounded-full bg-[#25D366] shrink-0" />
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 bg-[#EFEAE2]">
              {/* Chat Bubbles */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {activeThread && activeThread.messages.length > 0 ? (
                  activeThread.messages.map((msg) => {
                    const isOutbound = msg.direction === 'outbound';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${
                          isOutbound ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        <div
                          className={`max-w-[82%] px-3 py-2 rounded-xl text-xs shadow-sm break-words ${
                            isOutbound
                              ? 'bg-[#D9FDD3] text-slate-900 rounded-tr-none'
                              : 'bg-white text-slate-900 rounded-tl-none'
                          }`}
                        >
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {msg.body}
                          </p>
                          <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-slate-500">
                            <span>{formatMsgTime(msg.created_at)}</span>
                            {isOutbound &&
                              (msg.status === 'sent' ||
                              msg.status === 'delivered' ? (
                                <CheckCheck className="w-3 h-3 text-sky-600" />
                              ) : msg.status === 'queued' ? (
                                <Clock className="w-2.5 h-2.5 text-slate-400" />
                              ) : (
                                <Check className="w-3 h-3 text-slate-500" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center text-[11px] text-slate-600 py-8">
                    Start a WhatsApp conversation with{' '}
                    {formatDisplayPhone(activePhoneKey)}.
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Reply Input Bar */}
              <form
                onSubmit={handleSendReply}
                className="p-2.5 bg-[#F0F2F5] border-t border-[#DCE7E0] flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type a WhatsApp reply..."
                  className="flex-1 px-3 py-2 rounded-full border border-[#DCE7E0] bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#14532D]"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || sending}
                  className="w-9 h-9 rounded-full bg-[#14532D] hover:bg-[#0E3F22] text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors cursor-pointer"
                  aria-label="Send WhatsApp reply"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Clean Official WhatsApp Floating Icon Button */}
      <button
        type="button"
        onClick={handleWidgetClick}
        className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-xl flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer border-2 border-white"
        aria-label={isAdmin ? 'Open WhatsApp Inbox' : 'Chat on WhatsApp'}
        title={isAdmin ? 'TOLAND WhatsApp Inbox' : 'Chat on WhatsApp'}
      >
        <WhatsAppIcon className="w-6 h-6 sm:w-7 sm:h-7" />
        {isAdmin && (
          <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#14532D] border-2 border-white" />
        )}
      </button>
    </div>
  );
}
