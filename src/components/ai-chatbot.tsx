
"use client";
import { mistakeLabel } from '@/lib/mistakes';
import { fitCoachingContext } from '@/ai/coaching-context';
import { createAppError } from '@/lib/app-error';
import { uiMessage } from '@/lib/i18n';

import { aiCoachingChatbotForQuizReview } from '@/ai/client-flows';
import { LatexText } from '@/components/latex-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getAiError } from '@/lib/ai-error-message';
import { showErrorToast } from '@/lib/error-toast';
import { translatedError } from '@/lib/i18n/errors';
import { TranslationSet } from '@/lib/translations';
import type { QuizHistoryItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Loader2,Minus,Send,Sparkles,User } from 'lucide-react';
import { useAiRequestScope } from '@/hooks/use-ai-request-scope';
import React,{ useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react';

interface ChatMessage {
  role: 'user' | 'model';
  message: string;
}

interface AiChatbotProps {
  sessionId: string | null;
  t: TranslationSet;
  lang: string;
  results: QuizHistoryItem | null;
  trigger: { message: string, timestamp: number } | null;
}

const WINDOW_SIZE = 60;
const ChatBubble = React.memo(function ChatBubble({ m }: { m: ChatMessage }) {
  return (
    <div className={cn("flex items-end gap-2", m.role === 'user' ? 'flex-row-reverse' : 'flex-row')}>
      <div className={cn(
        "w-6 h-6 rounded-full flex items-center justify-center shrink-0 border-2",
        m.role === 'user' ? 'bg-primary border-primary/20' : 'bg-muted border-border'
      )}>
        {m.role === 'user' ? <User className="w-3 h-3 text-primary" /> : <Sparkles className="w-3 h-3 text-primary" />}
      </div>
      <div className={cn(
        "max-w-[85%] p-3 md:p-4 rounded-xl md:rounded-2xl text-xs md:text-sm font-bold leading-relaxed shadow-duo border-[2px] md:border-[3px] transition-all",
        m.role === 'user'
          ? 'bg-primary text-primary-foreground border-primary/20 rounded-br-none'
          : 'bg-card text-foreground border-border rounded-bl-none'
      )}>
        <LatexText text={m.message} />
      </div>
    </div>
  );
});

// Only the current window is React state. Failed messages stay visible in
// the local transcript but never enter the successful exchanges used for recall.
function useTranscript() {
  const history = useRef<ChatMessage[]>([]);
  const [page, setPage] = useState({ start: 0, messages: [] as ChatMessage[], latest: true });
  const bounds = useRef({ start: 0, latest: true });
  const show = useCallback((start: number, end: number) => {
    const latest = end >= history.current.length;
    bounds.current = { start, latest };
    setPage({ start, messages: history.current.slice(start, end), latest });
  }, []);
  const append = useCallback((item: ChatMessage) => {
    const total = history.current.push(item);
    const { start, latest } = bounds.current;
    if (latest) show(Math.max(start, total - WINDOW_SIZE), total);
  }, [show]);
  const reset = useCallback(() => { history.current = []; show(0, 0); }, [show]);
  return { page, show, append, reset };
}

function newConversation() {
  return { exchanges: [] as ChatMessage[], recentStart: 0, byteLengths: new WeakMap<object, number>() };
}

export default function AiChatbot({ t, lang, results, sessionId, trigger }: AiChatbotProps) {
  const aiRequest = useAiRequestScope();
  const [isOpen, setIsOpen] = useState(false);
  const { page, show, append, reset } = useTranscript();
  const savedScroll = useRef<number | null>(null);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [queued, setQueued] = useState<{ message: string; generation: number } | null>(null);
  const [queueFull, setQueueFull] = useState(false);
  const lastTrigger = useRef<number | null>(null);
  const generation = useRef(0);
  const conversation = useRef<ReturnType<typeof newConversation> | null>(null);
  const requestPending = useRef(false);
  useLayoutEffect(() => {
    const lifecycle = generation;
    lifecycle.current++;
    conversation.current = newConversation();
    requestPending.current = false;
    savedScroll.current = null;
    setQueued(null);
    setQueueFull(false);
    reset();
    setInput('');
    setIsTyping(false);
    return () => { lifecycle.current++; aiRequest.cancel(); };
  }, [sessionId, aiRequest, reset]);

  /**
   * Onboarding: Auto-open on first visit
   */
  useEffect(() => {
    try {
    const hasSeenChat = localStorage.getItem('shark_chat_seen');
    if (!hasSeenChat) {
      setIsOpen(true);
      localStorage.setItem('shark_chat_seen', 'true');
    }
    } catch { /* The chat can still be opened manually. */ }
  }, []);

  useLayoutEffect(() => {
    const log = scrollRef.current;
    if (!isOpen || !log) return;
    log.scrollTop = savedScroll.current ?? log.scrollHeight;
    savedScroll.current = null;
  }, [isOpen, page]);

  const visibleMessages = React.useMemo(() => page.messages.map((message, index) =>
    <ChatBubble key={page.start + index} m={message} />), [page]);
  const intro = React.useMemo<ChatMessage>(() => ({ role: 'model', message: t.botIntro }), [t.botIntro]);

  const browse = (forward: boolean) => {
    savedScroll.current = forward ? 0 : null;
    const next = page.start + page.messages.length;
    if (forward) show(next, next + WINDOW_SIZE);
    else show(Math.max(0, page.start - WINDOW_SIZE), page.start);
    scrollRef.current?.focus();
  };

  const { summary, questions } = React.useMemo(() => {
    const analysis = results?.analysis;

    const errorAnalysis: Record<string, number> = Object.create(null);
    let correctAnswers = 0;
    const questions = (results?.quizResults ?? []).map((item, index) => {
      const category = mistakeLabel(item, index, analysis);
      if (category) errorAnalysis[category] = (errorAnalysis[category] ?? 0) + 1;
      if (item.isCorrect) correctAnswers++;
      return {
        originalQuestionIndex: index,
        questionText: item.question,
        userAnswer: item.userAnswer,
        correctAnswer: item.correct,
        isCorrect: item.isCorrect,
        explanation: item.explanation,
        errorCategory: category ?? undefined
      };
    });
    const summary = {
      totalQuestions: questions.length,
      correctAnswers,
      incorrectAnswers: questions.length - correctAnswers,
      ...(analysis?.cognitiveMetrics ? { cognitiveMetrics: analysis.cognitiveMetrics } : {}),
      ...(analysis?.skillEvidence ? { skillEvidence: analysis.skillEvidence } : {}),
      errorAnalysis
    };

    return { summary, questions };
  }, [results]);

  const fetchAiResponse = useCallback(async (userMsg: string) => {
    const session = conversation.current;
    if (requestPending.current || !session) return;
    requestPending.current = true;
    const requestGeneration = generation.current;
    setIsTyping(true);
    try {
      const context = fitCoachingContext({
        userMessage: userMsg,
        preferredLanguage: lang as 'en' | 'vi',
        isVietnamese: lang === 'vi',
        quizSummary: summary,
        quizQuestions: questions,
        chatHistory: session.exchanges,
      }, session.recentStart, session.byteLengths);
      if (!context) {
        showErrorToast(createAppError('APP-PAYLOAD-TOO-LARGE', ''), lang as 'en' | 'vi');
        return;
      }
      const question: ChatMessage = { role: 'user', message: userMsg };
      savedScroll.current = null;
      append(question);
      setInput(current => current.trim() === userMsg ? '' : current);
      const response = await aiCoachingChatbotForQuizReview(context, { signal: aiRequest.start() });

      if (requestGeneration !== generation.current) return;
      if (!response.ok) {
        showErrorToast(response.error, lang as 'en' | 'vi');
        append({ role: 'model', message: translatedError(response.error.code, lang === 'vi' ? 'vi' : 'en') });
        return;
      }

      const answer: ChatMessage = { role: 'model', message: response.data.aiResponse };
      // Recall swaps one pair for one pair, so the ordinary recency window advances by the same count.
      session.recentStart = session.exchanges.length - (context.chatHistory?.length ?? 0);
      session.exchanges.push(question, answer);
      append(answer);
    } catch (e) {
      if (requestGeneration !== generation.current) return;
      console.error("Chatbot error:", e);
      const aiError = getAiError(e);
      showErrorToast(aiError, lang as 'en' | 'vi');
      append({
        role: 'model',
        message: translatedError(aiError.code, lang === 'vi' ? 'vi' : 'en')
      });
    } finally {
      if (requestGeneration === generation.current) { requestPending.current = false; setIsTyping(false); }
    }
  }, [summary, questions, lang, aiRequest, append]);

  useEffect(() => {
    if (!trigger?.message || trigger.timestamp === lastTrigger.current) return;
    lastTrigger.current = trigger.timestamp;
    setIsOpen(true);
    if (queued && queued.generation === generation.current) setQueueFull(true);
    else setQueued({ message: trigger.message, generation: generation.current });
  }, [trigger, queued]);

  useEffect(() => {
    if (!queued || queued.generation !== generation.current || isTyping || requestPending.current) return;
    setQueued(null);
    void fetchAiResponse(queued.message);
  }, [queued, isTyping, fetchAiResponse]);

  const handleSend = useCallback(async () => {
    if (!input.trim() || isTyping || requestPending.current) return;

    await fetchAiResponse(input.trim());
  }, [input, isTyping, fetchAiResponse]);

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation();
    savedScroll.current = scrollRef.current?.scrollTop ?? null;
    setIsOpen(false);
  };

  return (
    <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-[100] flex flex-col items-end gap-4 pointer-events-none max-w-[calc(100vw-32px)]">
      {isOpen && (
        <Card className="card-duo w-full sm:w-[350px] md:w-[420px] h-[500px] chat-panel md:h-[600px] flex flex-col overflow-hidden animate-in slide-in-from-bottom-12 fade-in duration-500 pointer-events-auto border-[3px] shadow-2xl">
          {/* Enhanced Header */}
          <div className="bg-primary p-4 md:p-5 flex items-center justify-between text-primary-foreground shadow-xl relative overflow-hidden group shrink-0">
            <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="flex items-center gap-3 md:gap-4 relative z-10">
              <div className="w-8 h-8 md:w-10 md:h-10 bg-white/20 rounded-xl md:rounded-2xl flex items-center justify-center border-2 border-white/30 backdrop-blur-md shadow-inner">
                <Sparkles className="w-4 h-4 md:w-5 md:h-5 fill-current text-primary-foreground" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline font-black text-base md:text-lg tracking-tight uppercase leading-none">{t.sharkCoach}</span>
                <span className="text-xs font-black uppercase tracking-wide mt-1">{t.aiAssistant}</span>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleClose}
              aria-label={uiMessage(lang, "aichatbot.minimize_chat")}
              className="relative z-20 text-primary-foreground hover:bg-white/20 h-9 w-9 md:h-10 md:w-10 rounded-xl transition-all active:scale-90 border-2 border-transparent hover:border-white/30"
            >
              <Minus className="w-5 h-5 md:w-6 md:h-6" />
            </Button>
          </div>

          {/* Chat Messages */}
          <div ref={scrollRef} role="log" aria-label={uiMessage(lang, 'aichatbot.messages')} tabIndex={0} className="flex-1 min-h-0 overflow-y-auto p-4 md:p-5 space-y-4 md:space-y-6 bg-background/50 backdrop-blur-xs custom-scrollbar focus-visible:outline-2 focus-visible:outline-primary">
            {page.start > 0
              ? <Button type="button" variant="outline" onClick={() => browse(false)}>
                  {lang === 'vi' ? 'Tin nhắn cũ hơn' : 'Older messages'}
                </Button>
              : <ChatBubble m={intro} />}
            {visibleMessages}
            {!page.latest && <Button type="button" variant="outline" onClick={() => browse(true)}>
              {lang === 'vi' ? 'Tin nhắn mới hơn' : 'Newer messages'}
            </Button>}
            {isTyping && page.latest && (
              <div className="flex justify-start items-end gap-2">
                <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center border-2 border-border">
                  <Sparkles className="w-3 h-3 text-primary" />
                </div>
                <div className="bg-card p-3 rounded-xl rounded-bl-none border-[2px] border-border shadow-duo flex gap-1.5 items-center">
                  <div className="w-1.5 h-1.5 bg-primary/40 rounded-full animate-bounce [animation-duration:0.8s]" />
                  <div className="w-1.5 h-1.5 bg-primary/60 rounded-full animate-bounce [animation-duration:0.8s] [animation-delay:0.2s]" />
                  <div className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce [animation-duration:0.8s] [animation-delay:0.4s]" />
                </div>
              </div>
            )}
          </div>

          {queued && <div className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
            <span role="status">{lang === 'vi' ? 'Một câu hỏi đang chờ gửi.' : 'One question is queued.'}</span>
            <Button type="button" variant="outline" onClick={() => setQueued(null)}>
              {lang === 'vi' ? 'Hủy gửi' : 'Cancel queued question'}
            </Button>
          </div>}
          {queueFull && <div role="alert" className="px-4 py-2 text-sm">
            {lang === 'vi' ? 'Hàng chờ đầy. Hãy gửi lại câu hỏi vừa chọn.' : 'Queue full. Please resend the last question.'}
            <Button variant="ghost" onClick={() => setQueueFull(false)}>{lang === 'vi' ? 'Đóng' : 'Dismiss'}</Button>
          </div>}
          {/* Input Area */}
          <div className="p-4 md:p-5 bg-card border-t-[3px] border-border flex gap-2 md:gap-3 items-center shrink-0">
            <div className="flex-1 relative">
              <input
                aria-label={t.chatPlaceholder}
                className="w-full bg-muted/30 rounded-xl md:rounded-2xl px-4 md:px-5 py-2.5 md:py-3.5 text-xs md:text-sm font-bold focus:outline-hidden focus:ring-[3px] focus:ring-primary/30 border-[2px] md:border-[3px] border-border focus:border-primary transition-all placeholder:text-muted-foreground"
                placeholder={t.chatPlaceholder}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.repeat && !event.nativeEvent.isComposing) handleSend();
                }}
                disabled={isTyping}
              />
            </div>
            <Button
              size="icon"
              aria-label={lang === 'vi' ? 'Gửi tin nhắn' : 'Send message'}
              onClick={handleSend}
              disabled={!input.trim() || isTyping}
              className="h-11 w-11 md:h-14 md:w-14 rounded-xl md:rounded-2xl btn-duo shadow-duo bg-primary hover:bg-primary/90 text-primary-foreground border-[2px] md:border-[3px] border-primary/20 shrink-0 transition-transform active:scale-90"
            >
              {isTyping ? <Loader2 className="w-5 h-5 md:w-6 md:h-6 animate-spin" /> : <Send className="w-5 h-5 md:w-6 md:h-6" />}
            </Button>
          </div>
        </Card>
      )}

      {/* Floating Trigger Button */}
      {!isOpen && (
        <Button
          size="lg"
          aria-label={t.askShark} onClick={() => setIsOpen(true)}
          className="h-16 w-16 md:h-20 md:w-20 rounded-2xl md:rounded-[2rem] shadow-[0_10px_30px_-5px_rgba(255,107,0,0.4)] btn-duo pointer-events-auto transition-all hover:scale-110 active:scale-95 bg-primary text-primary-foreground border-[3px] md:border-[4px] border-white/20 group relative overflow-hidden"
        >
          <div className="absolute inset-0 bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity animate-pulse" />
          <Sparkles className="w-8 h-8 md:w-10 md:h-10 fill-current relative z-10 drop-shadow-lg" />
        </Button>
      )}
    </div>
  );
}
