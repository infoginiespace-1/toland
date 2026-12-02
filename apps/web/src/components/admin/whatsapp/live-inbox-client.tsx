'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { resolveWhatsAppTemplateVars } from '@/lib/whatsapp-templates';
import { sortByPriorityAndLatest } from '@/lib/admin-sort';
import { ModalDialog } from '@/components/ui/modal-dialog';
import {
  Send,
  Search,
  MessageSquare,
  CheckCheck,
  Clock,
  AlertCircle,
  Plus,
  User,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Paperclip,
  ArrowLeft,
  Package,
  RefreshCw,
  X,
  FileText,
} from 'lucide-react';

interface WaMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  phone: string;
  body: string;
  priority?: number;
  template_key?: string | null;
  status: string;
  error?: string | null;
  metadata?: any;
  created_at: string;
}

interface WaTemplate {
  key: string;
  name: string;
  body: string;
}

interface ContactContext {
  name?: string;
  stage?: string;
  latestOrder?: {
    order_no: string;
    status: string;
    total: number;
  };
}

interface LiveInboxClientProps {
  initialMessages: WaMessage[];
  templates: WaTemplate[];
  contactNames: Record<string, string>;
  contactContexts?: Record<string, ContactContext>;
}

function normalizePhone10(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function LiveInboxClient({
  initialMessages,
  templates,
  contactNames,
  contactContexts = {},
}: LiveInboxClientProps) {
  const supabase = createClient();
  const [messages, setMessages] = useState<WaMessage[]>(initialMessages);
  const [threadSearch, setThreadSearch] = useState('');
  const [threadFilter, setThreadFilter] = useState<'all' | 'needs_reply'>('all');
  const [selectedPhone10, setSelectedPhone10] = useState<string>(() => {
    const first = initialMessages[0]?.phone;
    return first ? normalizePhone10(first) : '';
  });
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>('list');
  const [replyText, setReplyText] = useState('');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [showNewChat, setShowNewChat] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [attachment, setAttachment] = useState<{
    fileName: string;
    mimetype: string;
    base64: string;
    sizeKb: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Realtime subscription to public.wa_messages
  useEffect(() => {
    const channel = supabase
      .channel('wa_messages_live_inbox')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'wa_messages' },
        (payload) => {
          const newMsg = payload.new as WaMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [newMsg, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'wa_messages' },
        (payload) => {
          const updated = payload.new as WaMessage;
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  // Build threads grouped by 10-digit phone number
  const threadMap = new Map<
    string,
    {
      phone10: string;
      displayPhone: string;
      name: string;
      latestMsg: WaMessage;
      msgs: WaMessage[];
    }
  >();

  const sortedNewestFirst = [...messages].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  sortedNewestFirst.forEach((m) => {
    const p10 = normalizePhone10(m.phone);
    if (!p10) return;
    const existing = threadMap.get(p10);
    const resolvedName = contactContexts[p10]?.name || contactNames[p10] || `+91 ${p10}`;
    if (!existing) {
      threadMap.set(p10, {
        phone10: p10,
        displayPhone: `+91 ${p10}`,
        name: resolvedName,
        latestMsg: m,
        msgs: [m],
      });
    } else {
      existing.msgs.push(m);
    }
  });

  if (selectedPhone10 && !threadMap.has(selectedPhone10)) {
    const resolvedName =
      contactContexts[selectedPhone10]?.name ||
      contactNames[selectedPhone10] ||
      `+91 ${selectedPhone10}`;
    threadMap.set(selectedPhone10, {
      phone10: selectedPhone10,
      displayPhone: `+91 ${selectedPhone10}`,
      name: resolvedName,
      latestMsg: {
        id: 'draft',
        direction: 'outbound',
        phone: `91${selectedPhone10}`,
        body: 'New conversation started',
        status: 'queued',
        created_at: new Date().toISOString(),
      },
      msgs: [],
    });
  }

  const allThreads = Array.from(threadMap.values());
  const needsReplyCount = allThreads.filter((t) => t.latestMsg.direction === 'inbound').length;

  const threads = sortByPriorityAndLatest(
    allThreads.filter((t) => {
      if (threadFilter === 'needs_reply' && t.latestMsg.direction !== 'inbound') return false;
      if (!threadSearch) return true;
      const q = threadSearch.toLowerCase();
      return (
        t.phone10.includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.latestMsg.body.toLowerCase().includes(q)
      );
    }),
    {
      getExtraRank: (t) => (t.latestMsg.direction === 'inbound' ? 0 : 1),
      getDate: (t) => t.latestMsg.created_at,
    }
  );

  const activeThread = selectedPhone10 ? threadMap.get(selectedPhone10) || null : threads[0] || null;
  const activeContext = activeThread ? contactContexts[activeThread.phone10] : undefined;
  const activeMessages = activeThread
    ? [...activeThread.msgs].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
    : [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedPhone10, activeMessages.length]);

  const handleSelectThread = (phone10: string) => {
    setSelectedPhone10(phone10);
    setMobilePane('chat');
    setSendError(null);
  };

  const handleLoadThreadHistory = async (phone10: string) => {
    try {
      setLoadingHistory(true);
      const res = await fetch(`/api/admin/whatsapp/messages?phone=${encodeURIComponent(phone10)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load history');
      const fetched: WaMessage[] = data.messages || [];
      if (fetched.length > 0) {
        setMessages((prev) => {
          const map = new Map(prev.map((m) => [m.id, m]));
          fetched.forEach((m) => map.set(m.id, m));
          return Array.from(map.values());
        });
      }
    } catch (err: any) {
      setSendError(err?.message || 'Error refreshing thread history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleApplyTemplate = (key: string) => {
    setSelectedTemplateKey(key);
    const tpl = templates.find((t) => t.key === key);
    if (tpl && activeThread) {
      const resolved = resolveWhatsAppTemplateVars(tpl.body, {
        name: activeThread.name.startsWith('+') ? 'Valued Customer' : activeThread.name,
        phone: `91${activeThread.phone10}`,
      });
      setReplyText(resolved);
    }
  };

  const handleGenerateAiDraft = async () => {
    if (!activeThread) return;
    const lastInbound = activeThread.msgs.find((m) => m.direction === 'inbound');
    const queryText = lastInbound ? lastInbound.body : 'Hello, please help with sizes and order status';

    try {
      setAiDrafting(true);
      setSendError(null);
      const res = await fetch('/api/admin/whatsapp/auto-replies/ai-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: activeThread.phone10,
          message: queryText,
          sender_name: activeThread.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI reply');

      if (data.reply) {
        setReplyText(data.reply);
      }
    } catch (err: any) {
      setSendError(err?.message || 'Error generating AI reply');
    } finally {
      setAiDrafting(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 3_800_000) {
      setSendError('Attachment must be 3.8 MB or smaller for WhatsApp delivery.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({
        fileName: file.name,
        mimetype: file.type || 'application/octet-stream',
        base64,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
      setSendError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || (!replyText.trim() && !attachment)) return;

    setSending(true);
    setSendError(null);
    try {
      const messageBody = replyText.trim() || (attachment ? `Document: ${attachment.fileName}` : '');
      const res = await fetch('/api/admin/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: `91${activeThread.phone10}`,
          message: messageBody,
          template_key: selectedTemplateKey || undefined,
          priority: 2,
          ...(attachment
            ? {
                attachment: {
                  fileName: attachment.fileName,
                  mimetype: attachment.mimetype,
                  base64: attachment.base64,
                },
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reply');

      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id) ? prev : [data.message, ...prev]
        );
      }
      setReplyText('');
      setSelectedTemplateKey('');
      setAttachment(null);
    } catch (err: any) {
      setSendError(err?.message || 'Error sending WhatsApp message');
    } finally {
      setSending(false);
    }
  };

  const handleStartNewChat = (e: React.FormEvent) => {
    e.preventDefault();
    const digits10 = normalizePhone10(newChatPhone);
    if (digits10.length < 10) {
      setSendError('Please enter a valid 10-digit WhatsApp mobile number.');
      return;
    }
    setSelectedPhone10(digits10);
    setMobilePane('chat');
    setShowNewChat(false);
    setNewChatPhone('');
  };

  return (
    <div className="bg-white border border-[#CFE0D5] rounded-2xl shadow-sm overflow-hidden">
      <div className="p-4 border-b border-[#CFE0D5] bg-[#F0F7F2]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#14532D]" />
            <span>Live Two-Way WhatsApp Inbox</span>
          </h2>
          <p className="text-xs text-slate-500">
            Real-time customer threads synced via Supabase Realtime &amp; Render Baileys Bridge.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewChat(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#14532D]/90 transition w-fit cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Chat</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 h-[540px] lg:h-[600px]">
        {/* Left: Conversation Threads (Mobile toggled, always visible on lg+) */}
        <div
          className={`${
            mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#CFE0D5] flex-col h-full overflow-hidden`}
        >
          <div className="p-3 border-b border-slate-100 shrink-0 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Search customer or phone..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setThreadFilter('all')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  threadFilter === 'all'
                    ? 'bg-[#14532D] text-white'
                    : 'bg-[#F0F7F2] text-slate-700 hover:bg-[#E3EFE7]'
                }`}
              >
                All ({allThreads.length})
              </button>
              <button
                type="button"
                onClick={() => setThreadFilter('needs_reply')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  threadFilter === 'needs_reply'
                    ? 'bg-[#14532D] text-white'
                    : 'bg-[#F0F7F2] text-slate-700 hover:bg-[#E3EFE7]'
                }`}
              >
                Needs Reply ({needsReplyCount})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {threads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No WhatsApp conversations yet.
              </div>
            ) : (
              threads.map((t) => {
                const isSelected = activeThread?.phone10 === t.phone10;
                const isInboundLatest = t.latestMsg.direction === 'inbound';
                const ctx = contactContexts[t.phone10];
                return (
                  <button
                    key={t.phone10}
                    type="button"
                    onClick={() => handleSelectThread(t.phone10)}
                    className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#F0F7F2] border-l-4 border-[#14532D]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-[#E3EFE7] text-[#14532D] flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span className="truncate">{t.name}</span>
                          {ctx?.stage && (
                            <span className="px-1.5 py-0.2 rounded bg-[#E3EFE7] text-[#14532D] text-[10px] font-bold uppercase shrink-0">
                              {ctx.stage}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {new Date(t.latestMsg.created_at).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {isInboundLatest && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Customer replied" />
                        )}
                        <p className="text-[11px] text-slate-500 truncate">
                          {t.latestMsg.direction === 'outbound' ? 'You: ' : ''}
                          {t.latestMsg.body}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Chat Thread & Reply Box */}
        <div
          className={`${
            mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-8 flex-col bg-slate-50/50 h-full overflow-hidden`}
        >
          {activeThread ? (
            <>
              {/* Active Contact Header */}
              <div className="p-3 bg-white border-b border-[#CFE0D5] flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    aria-label="Back to conversation list"
                    className="lg:hidden p-1.5 rounded-lg border border-[#CFE0D5] text-[#14532D] hover:bg-[#F0F7F2] transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="w-8 h-8 rounded-full bg-[#14532D] text-white flex items-center justify-center font-bold text-xs shrink-0">
                    {activeThread.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                      <span className="truncate">{activeThread.name}</span>
                      {activeContext?.stage && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] text-[10px] font-bold uppercase shrink-0">
                          {activeContext.stage}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">{activeThread.displayPhone}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeContext?.latestOrder && (
                    <Link
                      href="/admin/orders"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F0F7F2] border border-[#CFE0D5] text-[11px] font-semibold text-[#14532D] hover:bg-[#E3EFE7] transition"
                      title="View latest customer order in Orders Desk"
                    >
                      <Package className="w-3 h-3" />
                      <span>
                        #{activeContext.latestOrder.order_no} · {activeContext.latestOrder.status} · ₹
                        {activeContext.latestOrder.total.toLocaleString('en-IN')}
                      </span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => handleLoadThreadHistory(activeThread.phone10)}
                    disabled={loadingHistory}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-[#14532D] hover:bg-[#F0F7F2] transition cursor-pointer disabled:opacity-40"
                    title="Load complete history for this number"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Message Bubbles */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeMessages.length === 0 ? (
                  <div className="text-center text-xs text-slate-400 py-10">
                    Type a message or select a template below to start chatting with {activeThread.displayPhone}.
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isOut = msg.direction === 'outbound';
                    const attName = msg.metadata?.attachment?.fileName;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 shadow-subtle ${
                            isOut
                              ? 'bg-[#14532D] text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                          }`}
                        >
                          {attName && (
                            <div
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                                isOut ? 'bg-white/15 text-white' : 'bg-[#F0F7F2] text-[#14532D]'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[200px]">{attName}</span>
                            </div>
                          )}
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                          <div
                            className={`flex items-center justify-end gap-1.5 text-[11px] ${
                              isOut ? 'text-white/75' : 'text-slate-400'
                            }`}
                          >
                            <span>
                              {new Date(msg.created_at).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isOut && (
                              <>
                                {msg.status === 'sent' || msg.status === 'delivered' ? (
                                  <CheckCheck className="w-3 h-3 text-emerald-300" />
                                ) : msg.status === 'queued' ? (
                                  <Clock className="w-3 h-3 text-white/80" />
                                ) : (
                                  <span title={msg.error || 'Failed'} className="text-rose-200 flex items-center gap-0.5">
                                    <AlertCircle className="w-3 h-3" />
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Template Picker, Attachment & Reply Form */}
              <form onSubmit={handleSendReply} className="p-3 bg-white border-t border-[#CFE0D5] space-y-2 shrink-0">
                {sendError && (
                  <p className="text-[11px] text-rose-600 font-semibold">{sendError}</p>
                )}

                {attachment && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5] text-xs text-[#14532D]">
                    <span className="flex items-center gap-1.5 truncate font-medium">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{attachment.fileName}</span>
                      <span className="text-[11px] text-slate-500">({attachment.sizeKb} KB)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="p-0.5 rounded hover:bg-white text-slate-500 hover:text-rose-600 transition cursor-pointer"
                      aria-label="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                  <select
                    value={selectedTemplateKey}
                    onChange={(e) => handleApplyTemplate(e.target.value)}
                    className="flex-1 min-w-[160px] text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none focus:border-[#14532D]"
                  >
                    <option value="">Insert Quick Template (Optional)...</option>
                    {templates.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name} (#{t.key})
                      </option>
                    ))}
                  </select>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.xlsx,.xls"
                    onChange={handleFilePick}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CFE0D5] text-slate-700 hover:bg-[#F0F7F2] text-[11px] font-semibold cursor-pointer transition-colors shrink-0"
                    title="Attach PDF, image, CSV or Excel sheet (up to 3.8MB)"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-[#14532D]" />
                    <span>Attach</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateAiDraft}
                    disabled={aiDrafting || !activeThread}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] hover:bg-[#E3EFE7] text-[11px] font-bold cursor-pointer disabled:opacity-40 transition-colors shrink-0"
                    title="Generate natural AI reply with Gemini using customer order context"
                  >
                    {aiDrafting ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[#14532D]" />
                    ) : (
                      <Sparkles className="w-3 h-3 text-[#14532D]" />
                    )}
                    <span>{aiDrafting ? 'Drafting...' : 'AI Draft Reply'}</span>
                  </button>
                </div>

                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendReply(e);
                      }
                    }}
                    placeholder={`Reply to ${activeThread.displayPhone} (Enter to send)...`}
                    className="flex-1 px-3 py-2 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/30 text-xs focus:outline-none focus:border-[#14532D] resize-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || (!replyText.trim() && !attachment)}
                    className="px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-40 flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {sending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-xs text-slate-400">
              <MessageSquare className="w-10 h-10 text-slate-300 mb-2" />
              <p className="font-semibold text-slate-600">Select a conversation or start a New Chat</p>
            </div>
          )}
        </div>
      </div>

      <ModalDialog
        open={showNewChat}
        onClose={() => setShowNewChat(false)}
        title="Start New WhatsApp Chat"
        subtitle="Open a live two-way thread with any 10-digit Indian mobile number"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleStartNewChat} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              WhatsApp Mobile Number *
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-xs font-mono text-slate-500">
                +91
              </span>
              <input
                type="tel"
                required
                value={newChatPhone}
                onChange={(e) => setNewChatPhone(e.target.value)}
                placeholder="9876543210"
                className="w-full pl-11 pr-3 py-2 rounded-lg border border-[#CFE0D5] text-sm font-mono focus:outline-none focus:ring-1 focus:ring-[#14532D]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowNewChat(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#14532D]/90 transition cursor-pointer"
            >
              Open Thread
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
