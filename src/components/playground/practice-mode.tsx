
"use client";
import { browserUuid } from '@/lib/browser-uuid';
import { LEARNING_LIMITS } from '@/lib/data-limits';
import { messages,uiMessage } from '@/lib/i18n';
import type { DashboardStats } from '@/lib/stats-utils';

import { generatePractice,validateAcademicTopic } from '@/ai/client-flows';
import { useAiRequestScope } from '@/hooks/use-ai-request-scope';
import { useLearningDraft, useLearningLeaveGuard } from '@/hooks/use-learning-draft';
import { advanceAnswers, restorePractice, removeDraft } from '@/lib/learning-drafts';
import { DraftNotice } from '@/components/draft-notice';
import { NumericAnswer } from '@/components/numeric-answer';
import { scoreAlert } from '@/components/score-style';
import { SCORE_BANDS } from '@/lib/score-bands';
import { answersMatch, roundedPercent, validQuestionAnswer } from '@/lib/arena-scoring';
import { LatexText } from '@/components/latex-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUser } from '@/firebase';
import { useRequestScope } from '@/hooks/use-request-scope';
import { writeLearningRecord } from '@/lib/learning-client';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { useToast } from '@/hooks/use-toast';
import { getAiError } from '@/lib/ai-error-message';
import { showErrorToast,showUnexpectedErrorToast } from '@/lib/error-toast';
import { TranslationSet } from '@/lib/translations';
import type { Language, PracticeQuestion, QuizHistoryItem } from '@/lib/types';
import { practiceEvidence, practiceTopics } from '@/lib/practice-context';
import { cn } from '@/lib/utils';
import {
ArrowRight,
BrainCircuit,
CheckCircle2,
Info,
Loader2,
RotateCcw,
Sparkles,
Target,
Trophy,
XCircle,
Zap
} from 'lucide-react';
import React,{ useEffect,useMemo,useRef,useState } from 'react';

function compactAnswer({ userAnswer, isCorrect }: PracticeFeedback) {
  return { userAnswer, isCorrect };
}

interface PracticeModeProps {
  t: TranslationSet;
  lang: Language;
  weakPoints: DashboardStats['processedGroupedInsights'];
  history?: QuizHistoryItem[];
  historyPending?: boolean;
  totalAttempts: number;
  totalErrors: number;
  initialConcept?: string;
  initialTopicId?: string;
  onAskGuru: (msg: string) => void;
}

export default function PracticeMode({
  t, lang, weakPoints, history = [], historyPending, totalAttempts, totalErrors, initialConcept, initialTopicId, onAskGuru,
}: PracticeModeProps) {
  const { user } = useUser();
  const archiveRequest = useRequestScope();
  const aiRequest = useAiRequestScope();
  const { toast } = useToast();

  const topicsWithMistakes = useMemo(() => practiceTopics(weakPoints, history, lang, t), [weakPoints, history, lang, t]);

  const [concept, setConcept] = useState(initialConcept || (topicsWithMistakes[0]?.topic || ""));
  const [topicId, setTopicId] = useState(initialTopicId ?? (initialConcept ? undefined : topicsWithMistakes[0]?.topicId));
  const matches = topicsWithMistakes.filter(wp => topicId ? wp.topicId === topicId : wp.topic === concept);
  const selectedTopic = matches.length === 1 ? matches[0] : undefined;
  const targetConcept = selectedTopic?.topic ?? concept;
  const selectedId = selectedTopic?.topicId;
  const evidence = useMemo(() => selectedId ? practiceEvidence(history, selectedId) : undefined, [history, selectedId]);
  const [numQuestions, setNumQuestions] = useState(5);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<PracticeFeedback[]>([]);
  const [retained, setRetained] = useState<(PracticeFeedback | null)[]>();
  const [currentFeedback, setCurrentFeedback] = useState<PracticeFeedback | null>(null);
  const [shortAnswer, setShortAnswer] = useState("");
  const [isFinishing, setIsFinishing] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const advancing = useRef(false);
  const sessionId = useRef<string | null>(null);
  const [draftSessionId, setDraftSessionId] = useState<string | null>(null);
  const answerPending = useRef(false);
  const confirmLeave = useLearningLeaveGuard(questions.length > 0 && !isFinishing, lang);
  const draftValue = useMemo(() => questions.length && !isFinishing && draftSessionId ? ({
    id: draftSessionId, concept, questions, index: currentIndex, answers: answers.map(compactAnswer),
    retained: retained?.map(item => item && compactAnswer(item)),
    feedback: currentFeedback && compactAnswer(currentFeedback), input: shortAnswer,
  }) : null, [questions, isFinishing, concept, currentIndex, answers, currentFeedback, shortAnswer, draftSessionId, retained]);
  const draft = useLearningDraft(user?.uid, 'practice', draftValue, restorePractice, value => {
    setRetained(value.retained);
    sessionId.current = value.id; setDraftSessionId(value.id); setConcept(value.concept); setTopicId(undefined); setQuestions(value.questions);
    setCurrentIndex(value.index); setAnswers(value.answers); setCurrentFeedback(value.feedback); setShortAnswer(value.input);
  }, 'questions');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    if (!concept && topicsWithMistakes.length > 0) {
      setConcept(topicsWithMistakes[0].topic);
      setTopicId(topicsWithMistakes[0].topicId);
    }
  }, [topicsWithMistakes, concept]);

  const startSession = async () => {
    if (pending.current) return;
    if (!targetConcept.trim()) {
      showUnexpectedErrorToast('VALIDATION-CONCEPT-REQUIRED', 'Enter a concept before starting.', {}, lang);
      return;
    }

    const examples = evidence?.examples ?? [];
    const scope = {
      ...(selectedTopic?.subject ? { subject: selectedTopic.subject } : {}),
      ...(selectedTopic?.grade ? { grade: selectedTopic.grade } : {}),
    };
    pending.current = true;
    setIsValidating(true);
    try {
      const validation = await validateAcademicTopic({
        topic: targetConcept, ...scope,
        language: lang as 'en' | 'vi'
      }, { signal: aiRequest.start() });

      if (!mounted.current) return;
      if (!validation.ok) {
        showErrorToast(validation.error, lang);
        return;
      }

      if (!validation.data.isValid) {
        toast({
          variant: "destructive",
          title: t.invalidTopic.toUpperCase(),
          description: validation.data.reason || t.notAcademic.toUpperCase(),
        });
        setIsValidating(false);
        return;
      }

      setIsValidating(false);
      setIsGenerating(true);

      const result = await generatePractice({
        concept: targetConcept, numQuestions, language: lang, ...scope,
        ...(examples.length ? { mistakeContext: examples } : {}),
      }, { signal: aiRequest.start() });
      if (!mounted.current) return;
      if (!result.ok) {
        showErrorToast(result.error, lang);
        return;
      }
      sessionId.current = browserUuid();
      setDraftSessionId(sessionId.current);
      setConcept(targetConcept);
      setQuestions(result.data.questions);
      setCurrentIndex(0);
      setAnswers([]); setRetained(undefined);
    } catch (e) {
      console.error(e);
      showErrorToast(getAiError(e), lang);
      setIsValidating(false);
    } finally {
      pending.current = false;
      setIsValidating(false);
      setIsGenerating(false);
    }
  };

  const handleRetry = () => {
    aiRequest.cancel(); answerPending.current = false;
    sessionId.current = browserUuid();
    setDraftSessionId(sessionId.current);
    setCurrentIndex(0);
    setAnswers([]); setRetained(undefined);
    setCurrentFeedback(null);
    setIsFinishing(false);
    setShortAnswer("");
  };

  const handleAnswer = (ans: string) => {
    const q = questions[currentIndex];
    if (currentFeedback || answerPending.current || ans.length > LEARNING_LIMITS.answer || !ans.trim() || !validQuestionAnswer(q, ans)) return;
    answerPending.current = true;
    advancing.current = false;
    setCurrentFeedback({ ...q, userAnswer: ans, isCorrect: answersMatch(q, ans) });
  };

  const handleNext = async () => {
    if (!currentFeedback || isFinishing || advancing.current) return false;
    advancing.current = true;
    const updated = advanceAnswers(answers, currentFeedback, retained);
    const last = updated.length === questions.length;
    if (last && user) {
      const recordId = sessionId.current ??= browserUuid();
      try {
        await writeLearningRecord(user, 'practice', recordId, { schemaVersion: 2, concept, questions,
          userAnswers: updated.map(compactAnswer),
          score: roundedPercent(updated.filter(a => a.isCorrect).length, questions.length) }, archiveRequest.start());
      } catch (cause) {
        if (mounted.current) errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `users/${user.uid}/practice/${recordId}`, operation: 'create' }, cause));
        advancing.current = false;
        return false;
      }
      if (!mounted.current) return false;
    }
    if (retained) setRetained(retained.map((item, i) => i < updated.length ? null : item));
    setAnswers(updated); setCurrentFeedback(null); setShortAnswer(''); answerPending.current = false;
    if (last) setIsFinishing(true); else setCurrentIndex(updated.length);
    return true;
  };

  const handleAskGuruForDetail = () => {
    const q = questions[currentIndex];
    if (!q || !currentFeedback) return;
    const message = `${t.askSharkGuruPrompt}\n\n📍 **${messages(lang).common.question}**: "${q.question}"\n✅ **${t.correctAnswer}**: "${q.correct}"\n📝 **${t.explanation}**: "${q.explanation}"`;
    onAskGuru(message);
  };

  const handleBackToPlayground = () => {
    if (!confirmLeave()) return;
    if (user) removeDraft(user.uid, 'practice');
    aiRequest.cancel(); answerPending.current = false;
    setQuestions([]);
    setAnswers([]); setRetained(undefined);
    setCurrentIndex(0);
    setCurrentFeedback(null);
    setIsFinishing(false);
    setShortAnswer("");
  };

  const handleNumChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = parseInt(e.target.value);
    if (isNaN(val)) {
      setNumQuestions(0);
      return;
    }
    if (val > 50) val = 50;
    setNumQuestions(val);
  };

  const handleNumBlur = () => {
    if (numQuestions < 1) setNumQuestions(1);
  };

  const isPracticeDisabled = totalAttempts === 0 || totalErrors === 0;
  const disabledMessage = totalAttempts === 0 ? t.noHistoryToPractice : t.noMistakesToPractice;

  if (isGenerating) {
    return (
      <div className="flex flex-col items-center justify-center p-8 md:p-24 space-y-8 md:space-y-10 text-center">
        <div className="relative">
          <Loader2 className="w-16 h-16 md:w-28 md:h-28 animate-spin text-primary opacity-20" />
          <Zap className="absolute inset-0 m-auto w-8 h-8 md:w-14 md:h-14 text-primary animate-pulse" />
        </div>
        <p className="text-lg md:text-4xl font-headline font-black text-primary animate-pulse uppercase tracking-tight max-w-lg leading-tight px-4">
          {t.generatingPractice}
        </p>
      </div>
    );
  }

  if (isFinishing) {
    const correctCount = answers.filter(a => a.isCorrect).length;
    const score = roundedPercent(correctCount, questions.length);
    return (
      <div className="w-full max-w-4xl space-y-6 md:space-y-16 animate-in zoom-in-95 duration-500 px-4">
        <Card className="card-duo p-6 md:p-20 text-center space-y-8 md:space-y-10 border-primary/20 bg-primary/5">
          <div className="relative inline-block">
            <div className="w-20 h-20 md:w-40 md:h-40 rounded-full bg-secondary mx-auto flex items-center justify-center shadow-duo border-4 border-white/20">
              <Trophy className="w-10 h-10 md:w-20 md:h-20 text-primary fill-current animate-bounce-subtle" />
            </div>
            <div className={cn("absolute -top-2 -right-2 md:-top-3 md:-right-3 rounded-lg md:rounded-2xl px-3 md:px-6 py-1 md:py-3 text-sm md:text-3xl font-black shadow-xl border-2 md:border-4 border-white/20 animate-in zoom-in-50 delay-300", scoreAlert(score)?.panel ?? "bg-primary text-primary-foreground")}>
              {score}%
            </div>
          </div>

          <div className="space-y-3 md:space-y-4">
            <h2 className="text-2xl md:text-6xl font-headline font-black text-primary uppercase tracking-tighter leading-tight">{t.practiceResult}</h2>
            <p className="text-sm md:text-2xl font-bold text-muted-foreground italic leading-relaxed max-w-2xl mx-auto px-1">
              {score >= SCORE_BANDS[3].min ? t.scoreImprovement : t.scoreRetry}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 md:gap-6 justify-center pt-4 md:pt-8">
            <Button variant="outline" onClick={handleRetry} className="btn-duo h-12 md:h-20 rounded-xl md:rounded-[2rem] px-6 md:px-10 font-black uppercase text-xs md:text-lg tracking-wide bg-card">
              <RotateCcw className="mr-1.5 md:mr-3 w-4 h-4 md:w-6 md:h-6" /> {t.retryPractice}
            </Button>
            <Button onClick={handleBackToPlayground} className="btn-duo h-12 md:h-20 rounded-xl md:rounded-[2rem] px-6 md:px-12 bg-primary text-primary-foreground font-black uppercase text-xs md:text-lg tracking-wide border-2 md:border-4 border-white/20">
              {t.backToPlayground} <ArrowRight className="ml-1.5 md:ml-3 w-4 h-4 md:w-6 md:h-6" />
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (questions.length > 0) {
    const q = questions[currentIndex];
    return (
      <div className="w-full max-w-5xl space-y-6 md:space-y-12 animate-in slide-in-from-bottom-8 duration-500 px-4">
        <DraftNotice {...draft} lang={lang} />
        <div className="space-y-3 md:space-y-4">
          <div className="flex justify-between items-end text-xs md:text-sm font-black text-muted-foreground uppercase tracking-wide px-1">
            <span className="bg-muted px-2.5 py-1 md:px-4 md:py-1.5 rounded-full border-2">{t.practice}: {currentIndex + 1} / {questions.length}</span>
            <span className="text-primary truncate max-w-[120px] md:max-w-md flex items-center gap-1.5 md:gap-2">
              <BrainCircuit className="w-3.5 h-3.5 md:w-5 md:h-5" /> {concept.toUpperCase()}
            </span>
          </div>
          <div className="progress-duo h-2.5 md:h-5 border-[2px]">
            <div className="progress-duo-bar" style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }} />
          </div>
        </div>

        {/* Keep answer/feedback targets still while the learner scrolls between them. */}
        <Card className="card-duo hover:translate-y-0 p-5 md:p-16 min-h-[350px] md:min-h-[550px] flex flex-col justify-between shadow-none hover:shadow-[0_15px_0_0_var(--duo-shadow)] transition-all relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full -mr-32 -mt-32 blur-3xl pointer-events-none" />

          <div className="space-y-6 md:space-y-12 relative z-10">
            <h2 className="text-lg sm:text-2xl md:text-3xl font-headline font-black leading-normal tracking-tight text-foreground uppercase">
              <LatexText text={q.question} />
            </h2>

            {q.type === 'Multiple Choice' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-6">
                {q.options?.map((opt, i) => (
                  <Button
                    key={i}
                    variant="outline"
                    disabled={!!currentFeedback}
                    onClick={() => handleAnswer(opt)}
                    className={cn(
                      "h-auto min-h-[60px] md:min-h-[90px] py-3.5 md:py-6 px-5 md:px-10 rounded-xl md:rounded-[2rem] border-[3px] font-black text-xs md:text-xl whitespace-normal break-words leading-tight btn-duo bg-card transition-all text-left justify-start",
                      currentFeedback && answersMatch(q, opt) ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                      currentFeedback && opt === currentFeedback.userAnswer && !currentFeedback.isCorrect ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                      "border-border hover:border-primary/40 hover:bg-primary/5"
                    )}
                  >
                    <LatexText text={opt} />
                  </Button>
                ))}
              </div>
            ) : (
              <NumericAnswer t={t} lang={lang} value={shortAnswer} disabled={!!currentFeedback}
                onChange={setShortAnswer} onSubmit={handleAnswer} />
            )}
          </div>

          {currentFeedback && (
            <div className={cn(
              "mt-8 md:mt-16 p-6 md:p-12 rounded-xl md:rounded-[3rem] border-[3px] md:border-[5px] animate-in slide-in-from-top-6 duration-500 space-y-6 md:space-y-10 shadow-2xl relative",
              currentFeedback.isCorrect ? "bg-green-50 border-green-200 dark:bg-green-900/20" : "bg-red-50 border-red-200 dark:bg-red-900/20"
            )}>
              <div className="flex items-center gap-3 md:gap-8">
                {currentFeedback.isCorrect ? <CheckCircle2 className="w-8 h-8 md:w-16 md:h-16 text-green-500" /> : <XCircle className="w-8 h-8 md:w-16 md:h-16 text-red-500" />}
                <span className={cn("text-xl md:text-5xl font-headline font-black uppercase tracking-tighter", currentFeedback.isCorrect ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400")}>
                  {currentFeedback.isCorrect ? t.correct : t.incorrect}
                </span>
              </div>

              <div className="space-y-6 md:space-y-8">
                <div className="space-y-2">
                  <p className="font-black text-muted-foreground uppercase text-xs tracking-wide pl-1">{t.correctAnswer}:</p>
                  <div className="p-4 md:p-6 bg-white/40 dark:bg-black/20 rounded-xl md:rounded-2xl border-2 border-foreground/10">
                    <p className="text-sm md:text-2xl font-bold text-foreground whitespace-normal break-words">
                      <LatexText text={q.correct} />
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between pl-1">
                    <span className="uppercase text-xs font-black text-muted-foreground tracking-wide">{t.explanation}:</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleAskGuruForDetail}
                      className="h-9 md:h-12 rounded-lg md:rounded-2xl text-xs md:text-sm font-black uppercase tracking-[0.15em] border-[2px] border-primary/20 text-primary hover:bg-primary/10 flex items-center gap-2 transition-all active:scale-95"
                    >
                      <Sparkles className="w-3.5 h-3.5 md:w-4 md:h-4 fill-current" /> {t.askShark}
                    </Button>
                  </div>
                  <div className="p-5 md:p-10 bg-primary/5 rounded-2xl md:rounded-[2.5rem] border-2 border-primary/10 text-xs md:text-lg font-bold leading-relaxed italic text-foreground whitespace-normal break-words shadow-inner">
                    <LatexText text={q.explanation} />
                  </div>
                </div>
              </div>

              <Button onClick={handleNext} className="w-full h-12 md:h-20 rounded-xl md:rounded-[2rem] btn-duo bg-foreground text-background font-headline font-black text-base md:text-4xl uppercase tracking-tighter">
                {currentIndex + 1 === questions.length ? t.finish : t.continue}
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  return (
    <Card className="card-duo w-full max-w-3xl p-6 md:p-16 space-y-8 md:space-y-14 group shadow-none hover:shadow-[0_15px_0_0_var(--duo-shadow)] border-primary/10 mx-2">
      <div className="space-y-4 text-center">
        <div className={cn(
          "w-16 h-16 md:w-28 md:h-28 rounded-xl md:rounded-[2.5rem] bg-primary/10 flex items-center justify-center border-[2px] md:border-[3px] border-primary/20 mx-auto transition-transform group-hover:scale-110 duration-500 shadow-duo",
          isPracticeDisabled && "opacity-40"
        )}>
          <BrainCircuit className="w-8 h-8 md:w-14 md:h-14 text-primary" />
        </div>
        <h2 className="text-2xl md:text-5xl font-headline font-black text-primary uppercase tracking-tighter leading-tight">{t.mistakePractice}</h2>
        <p className="text-xs font-black text-muted-foreground uppercase tracking-wide">{uiMessage(lang, "playgroundview.master_your_mistakes")}</p>
      </div>

      <div className="space-y-8 md:space-y-10">
        <div className="space-y-4 group">
          <Label id="practice-topic-label" className="text-xs font-black uppercase text-muted-foreground tracking-wide px-1 flex items-center gap-2 group-hover:text-primary transition-colors">
            <Target className="w-3.5 h-3.5 md:w-4 md:h-4 transition-transform group-hover:-translate-y-0.5" /> {t.selectTarget}
          </Label>

          {!isPracticeDisabled && topicsWithMistakes.length > 0 ? (
            <div role="group" aria-labelledby="practice-topic-label" className="flex flex-wrap gap-2 md:gap-3">
              {topicsWithMistakes.map(wp => (
                <Button
                  key={wp.topicId}
                  variant={selectedTopic?.topicId === wp.topicId ? "default" : "outline"}
                  disabled={isValidating || isGenerating}
                  onClick={() => { setConcept(wp.topic); setTopicId(wp.topicId); }}
                  aria-pressed={selectedTopic?.topicId === wp.topicId}
                  className={cn(
                    "h-auto min-h-10 md:min-h-16 max-w-full whitespace-normal [overflow-wrap:anywhere] rounded-lg md:rounded-[1.5rem] text-xs md:text-sm font-black uppercase tracking-wide border-[2px] md:border-[3px] px-4 md:px-10 btn-duo shadow-none transition-all",
                    selectedTopic?.topicId === wp.topicId
                      ? "bg-primary text-primary-foreground border-primary/20 translate-y-[-4px] shadow-duo"
                      : "bg-card border-border hover:border-primary/40 hover:bg-primary/5"
                  )}
                >
                  <LatexText text={wp.topic} />
                  {wp.detail && <span className="ml-2 text-xs">{wp.detail}</span>}
                </Button>
              ))}
            </div>
          ) : !historyPending && (
            <div className="p-8 md:p-16 bg-muted/20 border-[2px] md:border-[3px] border-dashed border-border rounded-xl md:rounded-[2rem] text-center animate-in fade-in duration-700 flex flex-col items-center gap-3 md:gap-4">
              <div className="w-10 h-10 md:w-16 md:h-16 rounded-full bg-muted/40 flex items-center justify-center">
                <Info className="w-5 h-5 md:w-8 md:h-8 text-muted-foreground opacity-50" />
              </div>
              <p className="text-xs md:text-sm font-black text-muted-foreground uppercase tracking-wide leading-loose max-w-sm">
                {disabledMessage}
              </p>
            </div>
          )}
        </div>

        <div className="space-y-4 group">
          {evidence?.omitted && !evidence.examples.length && <p role="status" className="text-sm text-muted-foreground">
            {lang === 'vi' ? 'Không thể gửi trọn vẹn ví dụ lỗi. Bài luyện sẽ dựa trên chủ đề.'
              : 'No complete mistake example fits. Practice will use the selected topic.'}
          </p>}
          <Label htmlFor="practice-count" className="text-xs font-black uppercase text-muted-foreground tracking-wide px-1 flex items-center gap-2 group-hover:text-primary transition-colors">
             <Zap className="w-3.5 h-3.5 md:w-4 md:h-4" /> {t.numQuestions} (1-50)
          </Label>
          <div className="flex items-center gap-3 md:gap-6">
            <Input
              type="number"
              id="practice-count"
              value={numQuestions}
              onChange={handleNumChange}
              onBlur={handleNumBlur}
              min={1} max={50}
              disabled={isPracticeDisabled || isValidating || isGenerating}
              className="h-12 md:h-20 rounded-xl md:rounded-[1.5rem] border-[3px] border-border font-black text-lg md:text-4xl bg-muted/10 text-center w-24 md:w-40 shadow-inner focus:ring-4 md:ring-8 focus:ring-primary/10 transition-all focus:border-primary disabled:opacity-30"
            />
            <span className="text-muted-foreground font-black uppercase text-xs tracking-wide">{uiMessage(lang, "playgroundview.practice_questions")}</span>
          </div>
        </div>

        <Button
          onClick={startSession}
          disabled={!targetConcept.trim() || isGenerating || isValidating || isPracticeDisabled}
          className="w-full h-14 md:h-24 rounded-xl md:rounded-[2.5rem] btn-duo bg-primary text-primary-foreground border-[3px] md:border-[5px] border-white/20 font-black text-base md:text-3xl uppercase tracking-[0.1em] shadow-duo group active:translate-y-2"
        >
          {isValidating ? (
            <div className="flex items-center gap-2 md:gap-3">
              <Loader2 className="w-5 h-5 md:w-10 md:h-10 animate-spin" />
              {t.analyzing}
            </div>
          ) : (
            <div className="flex items-center gap-2 md:gap-3">
              {t.startPractice} <ArrowRight className="ml-2 md:ml-4 w-5 h-5 md:w-10 md:h-10 group-hover:translate-x-2 transition-transform" />
            </div>
          )}
        </Button>
      </div>
    </Card>
  );
}

type PracticeFeedback = PracticeQuestion & { userAnswer: string; isCorrect: boolean };
