
"use client";
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { messages,uiMessage } from '@/lib/i18n';

import { generateQuestions,personalizedQuizPerformanceFeedback } from '@/ai/client-flows';
import { LatexText } from '@/components/latex-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getAiError } from '@/lib/ai-error-message';
import { answersMatch, validQuestionAnswer } from '@/lib/arena-scoring';
import { showErrorToast } from '@/lib/error-toast';
import { translatedError } from '@/lib/i18n/errors';
import type { QuizQuestion } from '@/lib/learning-session';
import { quizTypeSchema, validateQuizConfig } from '@/lib/quiz-config';
import { TranslationSet } from '@/lib/translations';
import { QuizAnalysis,QuizConfig,QuizHistoryItem,QuizResultItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { AlertTriangle,BookOpen,CheckCircle2,Clock,Loader2,Sparkles,XCircle } from 'lucide-react';
import { useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState } from 'react';
import { useAiRequestScope } from '@/hooks/use-ai-request-scope';
import { useLearningDraft, useLearningLeaveGuard } from '@/hooks/use-learning-draft';
import { advanceAnswers, recoverZeroProgress, quizDraftSchema, removeDraft, type QuizDraft } from '@/lib/learning-drafts';
import { readHistoryItem } from '@/lib/history-schema';
import { DraftNotice } from './draft-notice';
import { NumericAnswer } from './numeric-answer';

interface QuizViewProps {
  t: TranslationSet;
  lang: string;
  config: QuizConfig;
  initialQuestions: QuizQuestion[] | null;
  onFinish: (results: Omit<QuizHistoryItem, 'date' | 'lang'>, analysis?: QuizAnalysis) => Promise<boolean>;
  onReady?: (questions: QuizQuestion[]) => void;
  onAskGuru: (message: string) => void;
  askGuruDisabledReason?: string;
  blindAnswers?: boolean;
  draftOwner?: string;
  draftId?: string | null;
  draftAvailable?: boolean;
  sessionCheckpoint?: boolean;
  restoredCompletion?: QuizHistoryItem | null;
  progressKey?: string;
  startedAtMs?: number;
}

export default function QuizView({ t, lang, config, initialQuestions, onFinish, onReady, onAskGuru, askGuruDisabledReason, blindAnswers = false, draftOwner, draftId, draftAvailable = true, sessionCheckpoint = false, restoredCompletion, startedAtMs, progressKey }: QuizViewProps) {
  useLayoutEffect(() => {
    // Stop any outstanding explicit scroll before the answer controls are painted.
    const root = document.documentElement;
    const scroller = document.scrollingElement ?? root;
    scroller.scrollTop = window.scrollY;
    scroller.scrollLeft = window.scrollX;
  }, []);
  const aiRequest = useAiRequestScope();
  const [currentIdx, setCurrentIdx] = useState(restoredCompletion ? restoredCompletion.quizResults.length - 1 : 0);
  const [questions, setQuestions] = useState<QuizQuestion[]>(initialQuestions || []);
  const [answers, setAnswers] = useState<QuizResultItem[]>(restoredCompletion?.quizResults ?? []);
  const [retained, setRetained] = useState<(QuizResultItem | null)[]>();
  const [currentFeedback, setCurrentFeedback] = useState<QuizResultItem | null>(null);
  const [shortAnswerInput, setShortAnswerInput] = useState("");
  const [overallTimer, setOverallTimer] = useState(restoredCompletion?.totalTime ?? 0);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  const [questionStartTime, setQuestionStartTime] = useState(() => Date.now());
  const [isLoading, setIsLoading] = useState(!initialQuestions);
  const [isFinishing, setIsFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const finishingRef = useRef(!!restoredCompletion);
  const answerPending = useRef(false);
  const restoredResult = restoredCompletion ? { results: restoredCompletion, analysis: restoredCompletion.analysis } : null;
  const pendingResult = useRef<{ results: Omit<QuizHistoryItem, 'date' | 'lang'>; analysis?: QuizAnalysis } | null>(restoredResult);
  const [failedCompletion, setFailedCompletion] = useState<typeof pendingResult.current>(restoredResult);
  const [saveFailed, setSaveFailed] = useState(!!restoredCompletion);
  const [questionLanguage] = useState(lang);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const hasCountdown = remainingTime !== null;
  const [clockStartedAt, setClockStartedAt] = useState(() => startedAtMs ?? Date.now());
  useLearningLeaveGuard(questions.length > 0 && !isFinishing, lang === 'vi' ? 'vi' : 'en');

  useEffect(() => {
    if (config.timeLimit && !isNaN(parseInt(config.timeLimit))) {
      setRemainingTime(parseInt(config.timeLimit) * 60);
    }
  }, [config.timeLimit]);

  useEffect(() => {
    if (initialQuestions) {
      setQuestionStartTime(Date.now());
      return;
    }

    let active = true;
    async function loadQuestions() {
      setIsLoading(true);
      setError(null);
      try {
        const result = await generateQuestions({
          subject: config.subject === 'none' ? undefined : config.subject,
          grade: config.grade === 'none' ? undefined : config.grade,
          topic: config.topic,
          excludeNotes: config.excludeNotes,
          type: quizTypeSchema.parse(config.type),
          difficulty: config.difficulty,
          numQuestions: validateQuizConfig(config).numQuestions,
          language: questionLanguage as 'en' | 'vi',
        }, { signal: aiRequest.start() });
        if (!active) return;
        if (!result.ok) {
          showErrorToast(result.error, questionLanguage as 'en' | 'vi');
          setError(translatedError(result.error.code, questionLanguage === 'vi' ? 'vi' : 'en'));
          return;
        }
        const readyAt = Date.now();
        setClockStartedAt(readyAt);
        setQuestionStartTime(readyAt);
        setQuestions(result.data.questions);
        onReady?.(result.data.questions);
      } catch (err) {
        console.error("Failed to generate questions", err);
        const aiError = getAiError(err);
        showErrorToast(aiError, questionLanguage as 'en' | 'vi');
        setError(translatedError(aiError.code, questionLanguage === 'vi' ? 'vi' : 'en'));
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadQuestions();
    return () => { active = false; aiRequest.cancel(); };
  }, [config, questionLanguage, initialQuestions, onReady, aiRequest]);

  const draftKind = progressKey ?? (blindAnswers ? 'arena-progress' : 'quiz-progress');
  // History reads allow old formats. A resumable answer must still fit this question.
  const canResumeAnswer = (answer: QuizResultItem, index: number) => {
    const question = questions[index];
    if (!question || question.question !== answer.question || question.type !== answer.type) return false;
    if (answer.errorCategory === 'Time Expired') return answer.userAnswer === '-' && !answer.isCorrect;
    return validQuestionAnswer(question, answer.userAnswer) &&
      (blindAnswers || (question.correct === answer.correct && answersMatch(question, answer.userAnswer) === answer.isCorrect));
  };
  const draftValue = useMemo<QuizDraft | null>(() => draftId && questions.length && !(failedCompletion && sessionCheckpoint && draftAvailable) ? ({
    id: draftId, index: failedCompletion ? 0 : currentIdx,
    answers: failedCompletion ? [] : answers, retained: failedCompletion ? undefined : retained,
    feedback: failedCompletion ? null : currentFeedback, input: shortAnswerInput,
    startedAtMs: clockStartedAt, questionStartedAtMs: questionStartTime,
    ...(failedCompletion ? { completion: failedCompletion } : {}),
  }) : null, [draftId, draftAvailable, sessionCheckpoint, questions.length, currentIdx, answers, retained, currentFeedback, shortAnswerInput, questionStartTime, clockStartedAt, failedCompletion]);
  const draft = useLearningDraft<QuizDraft>(draftOwner, draftKind, draftValue, value => {
    const parsed = quizDraftSchema.safeParse(recoverZeroProgress(value, questions));
    if (!parsed.success || parsed.data.id !== draftId || parsed.data.index >= questions.length
      || parsed.data.retained?.some((item, i) => item && !canResumeAnswer(item, i))
      || parsed.data.answers.length > questions.length || !parsed.data.answers.every(canResumeAnswer)
      || (parsed.data.answers.length !== parsed.data.index && parsed.data.answers.length !== questions.length)
      || (parsed.data.feedback && !canResumeAnswer(parsed.data.feedback, parsed.data.index))) return null;
    return parsed.data;
  }, value => {
    if (restoredCompletion) return; // The immutable session checkpoint supersedes older progress.
    const start = startedAtMs ?? value.startedAtMs;
    setClockStartedAt(start);
    const elapsed = Math.max(0, Math.floor((Date.now() - start) / 1000));
    setOverallTimer(elapsed);
    if (config.timeLimit) setRemainingTime(Math.max(0, Number(config.timeLimit) * 60 - elapsed));
    setRetained(value.retained);
    setCurrentIdx(value.index); setAnswers(value.answers); setCurrentFeedback(value.feedback);
    setShortAnswerInput(value.input); setQuestionStartTime(value.questionStartedAtMs);
    if (value.completion && typeof value.completion === 'object' && 'results' in value.completion) {
      const stored = readHistoryItem('draft-completion', { ...value.completion.results as object, ...('analysis' in value.completion ? { analysis: value.completion.analysis } : {}), date: Date.now(), lang });
      if (stored && stored.quizResults.length === questions.length && stored.quizResults.every(canResumeAnswer)) {
        pendingResult.current = { results: stored, ...(stored.analysis ? { analysis: stored.analysis } : {}) };
        setFailedCompletion(pendingResult.current);
        finishingRef.current = true; setSaveFailed(true);
      }
    }
  }, 'answers');

  const saveResult = useCallback(async () => {
    if (!pendingResult.current) return;
    setSaveFailed(false);
    setIsFinishing(true);
    try {
      const saved = await onFinish(pendingResult.current.results, pendingResult.current.analysis);
      if (!saved) throw new Error('Save failed');
      if (draftOwner) removeDraft(draftOwner, draftKind);
    } catch {
      if (mountedRef.current) { setFailedCompletion(pendingResult.current); setSaveFailed(true); setIsFinishing(false); }
    }
  }, [onFinish, draftOwner, draftKind]);

  const completeQuiz = useCallback(async (finalAnswers: QuizResultItem[]) => {
    if (finishingRef.current || !mountedRef.current) return;
    finishingRef.current = true;
    setIsFinishing(true);
    let analysis: QuizAnalysis | undefined;
    let finalConfig = config;
    if (!blindAnswers) {
      try {
        const result = await personalizedQuizPerformanceFeedback({ quizResults: finalAnswers, originalTopic: config.topic }, { signal: aiRequest.start() });
        if (!mountedRef.current) return;
        if (result.ok) {
          const { topicEn, topicVi, ...savedAnalysis } = result.data;
          analysis = savedAnalysis;
          finalConfig = { ...config, topicEn, topicVi };
        } else showErrorToast(result.error, lang as 'en' | 'vi');
      } catch {
        if (!mountedRef.current) return;
      }
    }
    if (mountedRef.current) {
      pendingResult.current = { results: { quizResults: finalAnswers, totalTime: overallTimer, config: finalConfig }, analysis };
      await saveResult();
    }
  }, [config, lang, saveResult, overallTimer, aiRequest, blindAnswers]);
  useEffect(() => {
    if (questions.length > 0 && answers.length === questions.length && !saveFailed) void completeQuiz(answers);
  }, [questions.length, answers, completeQuiz, saveFailed]);

  const handleAutoFinish = useCallback(async () => {
    const completed = currentFeedback ? [...answers, currentFeedback] : [...answers];
    const unanswered: QuizResultItem[] = questions.slice(completed.length).map((question, i) => retained?.[completed.length + i] ?? ({ ...question, userAnswer: '-', isCorrect: false, timeTakenSeconds: 0, errorCategory: 'Time Expired', aiFeedback: null }));
    await completeQuiz([...completed, ...unanswered]);
  }, [answers, currentFeedback, retained, questions, completeQuiz]);

  useEffect(() => {
    if (isLoading || isFinishing || saveFailed || error) return;

    const offset = Date.now() - clockStartedAt;
    const baseline = performance.now();
    const tick = () => {
      const elapsed = Math.max(0, Math.floor((offset + performance.now() - baseline) / 1000));
      setOverallTimer(elapsed);
      if (hasCountdown) {
        setRemainingTime(Math.max(0, Number(config.timeLimit) * 60 - elapsed));
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [isLoading, isFinishing, hasCountdown, saveFailed, error, config.timeLimit, clockStartedAt]);

  useEffect(() => {
    if (remainingTime === 0 && !isFinishing) {
      handleAutoFinish();
    }
  }, [remainingTime, isFinishing, handleAutoFinish]);

  const handleAnswer = useCallback((userAnswer: string) => {
    if (answerPending.current || finishingRef.current || currentFeedback || userAnswer.length > LEARNING_LIMITS.answer || !userAnswer.trim()) return;
    const current = questions[currentIdx];
    if (!validQuestionAnswer(current, userAnswer)) return;
    answerPending.current = true;
    setCurrentFeedback({
      ...current, userAnswer, isCorrect: !blindAnswers && answersMatch(current, userAnswer),
      timeTakenSeconds: Math.max(0, Date.now() - questionStartTime) / 1000, errorCategory: null, aiFeedback: null,
    });
  }, [questions, currentIdx, questionStartTime, currentFeedback, blindAnswers]);

  const handleNextAction = useCallback(async () => {
    if (!currentFeedback || finishingRef.current) return;
    const updatedAnswers = advanceAnswers(answers, currentFeedback, retained);
    setAnswers(updatedAnswers);
    if (retained) setRetained(retained.map((item, i) => i < updatedAnswers.length ? null : item));
    setCurrentFeedback(null);
    setShortAnswerInput('');
    answerPending.current = false;
    if (updatedAnswers.length < questions.length) {
      setCurrentIdx(updatedAnswers.length);
      setQuestionStartTime(Date.now());
    } else {
      setCurrentIdx(questions.length - 1);
      await completeQuiz(updatedAnswers);
    }
  }, [answers, currentFeedback, retained, questions.length, completeQuiz]);

  const handleAskGuruForDetail = useCallback(() => {
    const currentQ = questions[currentIdx];
    if (!currentQ || !currentFeedback || askGuruDisabledReason) return;

    const questionLabel = messages(lang === 'vi' ? 'vi' : 'en').common.question;
    const message = `${t.askSharkGuruPrompt}\n\n📍 **${questionLabel}**: "${currentQ.question}"\n✅ **${t.correctAnswer}**: "${currentQ.correct}"\n📝 **${uiMessage(lang, 'quiz.initial_explanation')}**: "${currentQ.explanation}"`;
    onAskGuru(message);
  }, [questions, currentIdx, currentFeedback, onAskGuru, askGuruDisabledReason, t.askSharkGuruPrompt, t.correctAnswer, lang]);

  const formattedRemainingTime = useMemo(() => {
    if (remainingTime === null) return null;
    const m = Math.floor(remainingTime / 60);
    const s = remainingTime % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }, [remainingTime]);

  if (saveFailed) return <Card role="alert" className="p-8 text-center space-y-4">
    <p>{uiMessage(lang, "quizview.results_could_not_be_saved_your_answers")}</p>
    {draftOwner && !draftAvailable && <DraftNotice {...draft} available={false} lang={lang === 'vi' ? 'vi' : 'en'} />}
    <Button onClick={saveResult}>{uiMessage(lang, "quizview.retry")}</Button>
  </Card>;

  if (isLoading || isFinishing) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 md:p-20 space-y-8 animate-in fade-in duration-500">
        <Loader2 className="w-16 h-16 md:w-24 md:h-24 animate-spin text-primary opacity-90 stroke-[3px]" />
        <div className="max-w-3xl w-full text-center">
          <p className="text-xl md:text-5xl font-headline font-black text-primary animate-pulse tracking-tight uppercase leading-tight whitespace-normal break-words px-4">
            {isLoading ? t.generatingQuestions : (remainingTime === 0 ? t.timeExpired : t.analyzingResults)}
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="card-duo p-8 md:p-16 text-center space-y-6 max-w-xl mx-auto mt-20">
        <AlertTriangle className="w-16 h-16 md:w-20 md:h-20 text-destructive mx-auto" />
        <h1 className="text-xl md:text-3xl font-headline font-black uppercase text-destructive whitespace-normal break-words">{error}</h1>
        <Button onClick={() => window.location.reload()} className="btn-duo h-14 md:h-18 px-10 md:px-14 rounded-2xl bg-primary text-primary-foreground text-lg font-black uppercase tracking-wider">
          {uiMessage(lang, "quizview.retry_2")}
        </Button>
      </Card>
    );
  }

  const currentQ = questions[currentIdx];
  if (!currentQ) return null;

  const progress = ((currentIdx + 1) / questions.length) * 100;
  const isMultipleChoice = currentQ.type === "Multiple Choice" || currentQ.type === "True/False";

  return (
    <div className="max-w-4xl mx-auto space-y-8 md:space-y-10 animate-in fade-in slide-in-from-bottom-6 duration-700 px-1">
      {draftOwner && <DraftNotice {...draft} available={draft.available && draftAvailable} lang={lang === 'vi' ? 'vi' : 'en'} />}
      <div className="space-y-4 md:space-y-6">
        <div className="flex justify-between items-center text-xs font-black text-muted-foreground uppercase tracking-wide px-1">
          <span>{t.progress} {currentIdx + 1} / {questions.length}</span>
          <div className="flex items-center gap-2 md:gap-4">
            <span className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-full border-2 transition-all",
              remainingTime !== null && remainingTime < 30 ? "bg-red-500/10 border-red-500 text-red-500 animate-pulse" : "bg-muted/50 border-border/50 text-foreground shadow-xs"
            )}>
              <Clock className={cn("w-3.5 h-3.5 md:w-4 md:h-4", remainingTime !== null && remainingTime < 30 ? "text-red-500" : "text-primary")} />
              <span className="text-xs md:text-sm font-black">{formattedRemainingTime || `${Math.floor(overallTimer / 60)}:${(overallTimer % 60).toString().padStart(2, '0')}`}</span>
            </span>
          </div>
        </div>
        <div className="progress-duo h-4 md:h-6 border-2 border-border/30">
          <div className="progress-duo-bar" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <Card className="card-duo p-6 md:p-16 min-h-[400px] flex flex-col justify-between overflow-hidden relative group transition-all duration-700">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full -mr-32 -mt-32 blur-3xl pointer-events-none" />

        <div className="space-y-8 md:space-y-10 relative z-10">
          <div className="space-y-4">
            {currentQ.section && (
              <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 font-black uppercase text-xs tracking-wide py-1 md:py-1.5 px-3 md:px-4 rounded-lg md:rounded-xl">
                <BookOpen className="w-3 h-3 md:w-4 md:h-4 mr-1.5 md:mr-2" /> {currentQ.section}
              </Badge>
            )}
            <h1 className="text-xl md:text-4xl font-headline font-black leading-relaxed tracking-tight text-foreground whitespace-normal break-words">
              <LatexText text={currentQ.question} />
            </h1>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {isMultipleChoice ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                {currentQ.options?.map((opt: string, idx: number) => (
                  <Button
                    key={`${currentIdx}-${idx}`}
                    variant="outline"
                    disabled={!!currentFeedback}
                    onClick={() => handleAnswer(opt)}
                    className={cn(
                      "min-h-[4.5rem] h-auto py-4 rounded-2xl md:rounded-3xl border-[3px] font-black text-sm md:text-xl text-left justify-start px-6 md:px-8 btn-duo shadow-duo whitespace-normal break-words flex items-center transition-all",
                      !blindAnswers && currentFeedback && answersMatch(currentQ, opt)
                        ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                        : !blindAnswers && currentFeedback && opt === currentFeedback.userAnswer && !currentFeedback.isCorrect
                        ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                        : "border-border text-foreground hover:border-primary/50 hover:bg-primary/5 hover:-translate-y-1"
                    )}
                  >
                    <span className="w-full whitespace-normal break-words leading-tight">
                      <LatexText text={opt} />
                    </span>
                  </Button>
                ))}
              </div>
            ) : (
              <NumericAnswer t={t} lang={lang} value={shortAnswerInput} disabled={!!currentFeedback}
                onChange={setShortAnswerInput} onSubmit={handleAnswer} />
            )}
          </div>
        </div>

        {currentFeedback && blindAnswers && <div className="mt-8 space-y-4" role="status">
          <p>{lang === 'vi' ? 'Đã ghi nhận câu trả lời. Kết quả được chấm trên máy chủ sau khi nộp bài.' : 'Answer recorded. The server grades your answers after submission.'}</p>
          <Button className="w-full min-h-12" onClick={handleNextAction}>{currentIdx + 1 === questions.length ? t.finish : t.continue}</Button>
        </div>}
        {currentFeedback && !blindAnswers && (
          <div className={cn(
            "mt-10 md:mt-12 p-6 md:p-10 rounded-2xl md:rounded-3xl border-[3px] animate-in slide-in-from-top-6 duration-500 shadow-2xl relative overflow-hidden",
            currentFeedback.isCorrect
              ? "bg-green-50/80 border-green-200 dark:bg-green-900/20 dark:border-green-500/50"
              : "bg-red-50/80 border-red-200 dark:bg-red-900/20 dark:border-red-500/50"
          )}>
            <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4 mb-6">
              <div className="flex items-center gap-3 md:gap-4">
                {currentFeedback.isCorrect ?
                  <CheckCircle2 className="w-8 h-8 md:w-14 md:h-14 text-green-500" /> :
                  <XCircle className="w-8 h-8 md:w-14 md:h-14 text-red-500" />
                }
                <span className={cn(
                  "text-2xl md:text-5xl font-headline font-black uppercase tracking-tighter whitespace-normal break-words",
                  currentFeedback.isCorrect ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"
                )}>
                  {currentFeedback.isCorrect ? t.correct : t.incorrect}
                </span>
              </div>
              {currentFeedback.errorCategory === 'Careless Mistake' && (
                <div className="inline-block px-3 py-1.5 bg-red-100 text-red-800 rounded-xl text-xs font-black uppercase tracking-wide border-2 border-red-200 dark:bg-red-500/30 dark:text-red-200 dark:border-red-500/30 w-fit whitespace-normal break-words">
                  {t.carelessMistake}
                </div>
              )}
            </div>

            <div className="space-y-6 md:space-y-8">
              <div className="space-y-2">
                <p className="font-black text-muted-foreground uppercase text-xs tracking-wide pl-1">{t.correctAnswer}:</p>
                <div className="p-5 md:p-8 bg-white/40 dark:bg-black/20 rounded-2xl md:rounded-[2rem] border-2 border-foreground/10">
                  <p className="text-base md:text-2xl font-bold text-foreground whitespace-normal break-words">
                    <LatexText text={currentQ.correct} />
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between pl-1">
                  <span className="uppercase text-xs font-black text-muted-foreground tracking-wide">{t.explanation}:</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleAskGuruForDetail}
                    disabled={!!askGuruDisabledReason}
                    title={askGuruDisabledReason}
                    className="h-8 md:h-10 rounded-lg md:rounded-xl text-xs font-black uppercase tracking-wide border-2 border-primary/20 text-primary hover:bg-primary/10 transition-all active:scale-95"
                  >
                    <Sparkles className="w-3.5 h-3.5 md:w-4 md:h-4 mr-1.5 md:mr-2 fill-current" /> {t.askShark}
                  </Button>
                </div>
                {askGuruDisabledReason && <p className="text-sm text-muted-foreground">{askGuruDisabledReason}</p>}
                <div className="p-5 md:p-10 bg-primary/5 rounded-2xl md:rounded-[2.5rem] border-2 border-primary/10 text-xs md:text-xl font-bold leading-relaxed italic text-foreground whitespace-normal break-words shadow-inner">
                  <LatexText text={currentQ.explanation} />
                </div>
              </div>

              {currentFeedback.aiFeedback && (
                <div className="text-xs md:text-lg text-primary font-black mt-4 flex items-start gap-3 md:gap-4 bg-primary/10 p-4 md:p-6 rounded-2xl md:rounded-3xl border-[3px] border-primary/20 animate-in zoom-in-95 duration-300">
                  <Sparkles className="w-5 h-5 md:w-8 md:h-8 shrink-0 mt-0.5 text-primary" />
                  <div className="text-foreground">
                    <span className="text-primary uppercase text-xs tracking-wide block mb-1">{t.sharkFeedback}</span>
                    <div className="whitespace-normal break-words">
                      <LatexText text={currentFeedback.aiFeedback} />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <Button
              onClick={handleNextAction}
              className="w-full mt-10 md:mt-12 h-14 md:h-24 rounded-[1.2rem] md:rounded-[2.5rem] text-lg md:text-4xl font-headline font-black btn-duo shadow-duo bg-foreground text-background hover:scale-[1.02] active:scale-95 transition-all uppercase tracking-tighter"
            >
              <span className="whitespace-normal break-words leading-tight">{currentIdx + 1 === questions.length ? t.finish : t.continue}</span>
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
