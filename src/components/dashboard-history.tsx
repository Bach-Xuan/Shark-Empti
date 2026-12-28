"use client";
import { mistakeLabel } from '@/lib/mistakes';
import { formatStoredDate } from '@/lib/date-format';
import { uiMessage } from '@/lib/i18n';
import { errorCategoryLabel } from '@/lib/quiz-labels';
import { LatexText } from '@/components/latex-text';
import { UiText } from "@/components/ui-text";
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SkillSummary } from './skill-summary';
import { skillScores } from '@/lib/skill-scores';
import { scoreAlert } from './score-style';
import { roundedPercent } from '@/lib/arena-scoring';
import { studyTopic } from '@/lib/subjects';
import { BaseViewProps, QuizHistoryItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { AlertCircle, BookOpen, CheckCircle2, ChevronDown, ChevronUp, Clock, History, Target, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from './ui/badge';

type Props = BaseViewProps & { history: QuizHistoryItem[] };
const PAGE = 50;
const correctStyle = 'bg-green-50 border-green-200 text-green-800 dark:bg-green-950 dark:border-green-700 dark:text-green-100';
const wrongStyle = 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950 dark:border-red-700 dark:text-red-100';

export function AttemptHistory({ history, lang, t }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const [expandedAttempt, setExpandedAttempt] = useState<string | QuizHistoryItem | null>(null);
  if (expandedAttempt !== null && !history.some(item => (item.id ?? item) === expandedAttempt)) setExpandedAttempt(null);
  return (
    <DialogContent className="max-w-4xl w-[95vw] rounded-[1.5rem] md:rounded-[2.5rem] border-[3px] md:border-[4px] border-border shadow-2xl p-4 md:p-10 bg-background">
      <DialogHeader className="mb-4 md:mb-8">
        <DialogTitle className="text-lg md:text-4xl font-headline font-black text-primary uppercase tracking-tight flex items-center gap-2.5 md:gap-4 whitespace-normal break-words text-left">
          <History className="w-5 h-5 md:w-12 md:h-12 shrink-0" /> {t.detailedSessionHistory}
        </DialogTitle>
      </DialogHeader>
      <ScrollArea className="h-[55vh] md:h-[65vh] pr-1 md:pr-4 custom-scrollbar">
        <div className="space-y-3 md:space-y-6">
          {history.slice(0, limit).map((item, idx) => {
            const correct = item.quizResults.filter(result => result.isCorrect).length;
            const score = roundedPercent(correct, item.quizResults.length);
            const sessionTopic = studyTopic(item.config, lang, t);
            const identity = item.id ?? item;
            const expanded = expandedAttempt === identity;
            return (
              <Card key={item.id ?? idx} className="card-duo overflow-hidden border-border bg-card hover:border-primary/30 transition-all duration-300 shadow-none">
                <button type="button" aria-expanded={expanded}
                  className="w-full p-3 md:p-8 flex items-center justify-between cursor-pointer group"
                  onClick={() => setExpandedAttempt(expanded ? null : identity)}
                >
                  <span className="flex items-center gap-3 md:gap-6 flex-1 min-w-0">
                    <span className="w-8 h-8 md:w-14 md:h-14 rounded-lg md:rounded-2xl bg-muted flex flex-col items-center justify-center border-2 border-border shrink-0">
                      <span className="text-xs font-black uppercase tracking-tighter ">
                        {formatStoredDate(item.date, lang, { month: 'short' })}
                      </span>
                      <span className="text-xs md:text-xl font-black leading-none">{new Date(item.date).getDate()}</span>
                    </span>
                    <span className="flex flex-col gap-0.5 md:gap-1 min-w-0 flex-1 text-left">
                      <span className="font-headline font-black text-xs md:text-xl uppercase tracking-tight text-foreground whitespace-normal break-words leading-tight">
                        <LatexText text={sessionTopic} />
                      </span>
                      <span className="flex items-center gap-2 md:gap-3">
                        <span className="text-xs font-black uppercase text-muted-foreground tracking-wide flex items-center gap-1">
                          <Clock className="w-2 md:w-3 h-2 md:h-3" /> {formatStoredDate(item.date - item.totalTime * 1000, lang, { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="text-xs font-black uppercase text-primary tracking-wide flex items-center gap-1">
                          <Target className="w-2 md:w-3 h-2 md:h-3" /> {correct}/{item.quizResults.length}
                        </span>
                      </span>
                    </span>
                  </span>
                  {expanded ? <ChevronUp className="w-3 h-3 md:w-6 md:h-6 text-primary shrink-0" /> : <ChevronDown className="w-3 h-3 md:w-6 md:h-6 text-muted-foreground shrink-0" />}
                </button>
                {expanded && (
                  <div className="px-4 md:px-8 pb-4 md:pb-8 pt-1 space-y-6 md:space-y-10 border-t-2 md:border-t-[4px] border-border/50 animate-in slide-in-from-top-2 duration-300">
                    <div className="grid grid-cols-2 gap-2 md:gap-4 mt-4">
                      <div className="p-2 md:p-4 rounded-lg md:rounded-2xl bg-muted/30 border-2 border-border">
                        <span className="text-xs font-black uppercase tracking-wide text-muted-foreground block mb-1">{t.scoreLabel}</span>
                        <span className={cn("text-sm md:text-xl font-black", scoreAlert(score)?.text ?? "text-primary")}>{score}%</span>
                      </div>
                      <div className="p-2 md:p-4 rounded-lg md:rounded-2xl bg-muted/30 border-2 border-border">
                        <span className="text-xs font-black uppercase tracking-wide text-muted-foreground block mb-1">{t.duration}</span>
                        <span className="text-sm md:text-xl font-black">{Math.floor(item.totalTime / 60)}{t.minShort} {item.totalTime % 60}{t.secShort}</span>
                      </div>
                    </div>

                    {item.analysis && <SkillSummary scores={skillScores([item.analysis], t, [item])} lang={lang} />}
                    <div className="space-y-4">
                      <h5 className="text-xs font-black uppercase text-primary tracking-wide flex items-center gap-2 text-left">
                         <Target className="w-3 h-3 md:w-4 md:h-4" /> {uiMessage(lang, "dashboardview.question_details")}
                      </h5>
                      <div className="space-y-4 md:space-y-8">
                        {item.quizResults.map((res, qIdx) => (
                          <div key={qIdx} className="p-4 md:p-6 rounded-xl md:rounded-2xl border-2 border-border/50 bg-muted/10 space-y-4">
                            <div className="flex items-start gap-3">
                              {res.isCorrect ? (
                                <CheckCircle2 className="w-4 h-4 md:w-6 md:h-6 text-green-600 dark:text-green-400 stroke-[3px] shrink-0 mt-1" />
                              ) : (
                                <XCircle className="w-4 h-4 md:w-6 md:h-6 text-red-500 shrink-0 mt-1" />
                              )}
                              <div className="space-y-4 flex-1 min-w-0 text-left">
                                <div className="flex flex-col gap-2">
                                  {res.section && (
                                    <Badge variant="outline" className="w-fit bg-primary/5 text-primary border-primary/10 text-xs font-black uppercase tracking-wide px-2">
                                      <BookOpen className="w-2.5 h-2.5 mr-1" /> {res.section}
                                    </Badge>
                                  )}
                                  <p className="text-xs md:text-lg font-bold text-foreground leading-snug break-words">
                                    <span className="opacity-50 mr-2"><UiText id="questionOrdinal" /> {qIdx + 1}.</span>
                                    <LatexText text={res.question} />
                                  </p>
                                </div>
                                <div className="grid grid-cols-1 gap-4 pt-2">
                                  <div className="flex flex-col gap-1.5">
                                    <span className="text-xs font-black uppercase text-muted-foreground tracking-wide">{t.yourAnswer}:</span>
                                    <div className={cn(
                                      "text-xs md:text-base font-bold p-3 md:p-4 rounded-xl border-2",
                                      res.isCorrect ? correctStyle : wrongStyle
                                    )}>
                                      <LatexText text={res.userAnswer || '---'} />
                                    </div>
                                  </div>

                                  <div className="flex flex-col gap-1.5">
                                    <span className="text-xs font-black uppercase text-muted-foreground tracking-wide">{t.correctAnswer}:</span>
                                    <div className={cn("text-xs md:text-base font-bold p-3 md:p-4 rounded-xl border-2", correctStyle)}>
                                      <LatexText text={res.correct} />
                                    </div>
                                  </div>

                                  {res.explanation && (
                                    <div className="flex flex-col gap-1.5">
                                      <span className="text-xs font-black uppercase text-muted-foreground tracking-wide">{t.explanation}:</span>
                                      <div className="text-xs md:text-base font-bold p-3 md:p-4 rounded-xl border-2 border-primary/10 bg-primary/5 text-foreground leading-relaxed italic">
                                        <LatexText text={res.explanation} />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
        {history.length > limit && <Button onClick={() => setLimit(limit + PAGE)}>{uiMessage(lang, 'pagination.more')}</Button>}
      </ScrollArea>
    </DialogContent>
  );
}

export function ErrorHistory({ history, lang, t }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const { allErrors, hasMore } = useMemo(() => {
    const allErrors = [];
    for (const session of history) {
      let topic: string | undefined;
      let displayDate: string | undefined;
      for (const [index, item] of session.quizResults.entries()) {
        if (item.isCorrect) continue;
        if (allErrors.length === limit) return { allErrors, hasMore: true };
        topic ??= studyTopic(session.config, lang, t);
        displayDate ??= formatStoredDate(session.date, lang);
        allErrors.push({ ...item, errorCategory: mistakeLabel(item, index, session.analysis), topic, displayDate });
      }
    }
    return { allErrors, hasMore: false };
  }, [history, lang, limit, t]);
  return (
    <DialogContent className="max-w-4xl w-[95vw] rounded-[1.5rem] md:rounded-[2.5rem] border-[3px] md:border-[4px] border-border shadow-2xl p-4 md:p-10 bg-background">
      <DialogHeader className="mb-4 md:mb-8">
        <DialogTitle className="text-lg md:text-4xl font-headline font-black text-destructive uppercase tracking-tight flex items-center gap-2.5 md:gap-4 whitespace-normal break-words text-left">
          <AlertCircle className="w-5 h-5 md:w-12 md:h-12 shrink-0" /> {t.detailedErrorAnalysis}
        </DialogTitle>
      </DialogHeader>
      <ScrollArea className="h-[55vh] md:h-[65vh] pr-1 md:pr-4 custom-scrollbar">
        <div className="space-y-3 md:space-y-6">
          {allErrors.map((error, idx) => (
            <Card key={idx} className="card-duo p-4 md:p-8 bg-card border-border hover:border-destructive/30 transition-all duration-300 shadow-none">
              <div className="flex flex-col gap-3 md:gap-6">
                <div className="flex flex-col gap-2 md:gap-3 flex-1 min-w-0 text-left">
                  <div className="flex flex-wrap items-center gap-1.5 md:gap-3">
                    <div className="px-2 md:px-4 py-1 md:py-2 bg-destructive text-destructive-foreground rounded-lg md:rounded-2xl text-xs font-black uppercase tracking-wide border-2 border-white/20 shadow-duo flex items-center gap-1 md:gap-1.5">
                      <AlertCircle className="w-2 md:w-3 h-2 md:h-3" /> {errorCategoryLabel(error.errorCategory, t, lang)}
                    </div>
                    <div className="px-2 md:px-4 py-1 md:py-2 bg-primary/10 text-primary rounded-lg md:rounded-2xl text-xs font-black uppercase tracking-wide border-2 border-primary/20 flex items-center gap-1 md:gap-1.5">
                      <Target className="w-2 md:w-3 h-2 md:h-3" /> <LatexText text={error.topic} />
                    </div>
                    {error.section && (
                      <div className="px-2 md:px-4 py-1 md:py-2 bg-muted text-muted-foreground rounded-lg md:rounded-2xl text-xs font-black uppercase tracking-wide border-2 border-border/50 flex items-center gap-1 md:gap-1.5">
                        <BookOpen className="w-2 md:w-3 h-2 md:h-3" /> {error.section}
                      </div>
                    )}
                    <span className="text-xs font-black uppercase text-muted-foreground tracking-wide ml-auto">
                      {error.displayDate}
                    </span>
                  </div>
                  <h4 className="font-headline font-black text-xs md:text-xl text-foreground leading-snug whitespace-normal break-words mt-2">
                    <LatexText text={error.question} />
                  </h4>
                  <div className="space-y-4 md:space-y-4 bg-muted/30 p-4 md:p-6 rounded-xl md:rounded-[2rem] border-2 md:border-[4px] border-border/50 mt-2">
                    <div className="text-xs font-bold text-muted-foreground whitespace-normal break-words">
                      <span className="uppercase text-xs tracking-wide mr-2  block mb-1">{t.yourAnswer}:</span>
                      <div className={cn("p-3 rounded-lg border", wrongStyle)}><LatexText text={error.userAnswer} /></div>
                    </div>
                    <div className="text-xs font-bold text-green-800 dark:text-green-300 whitespace-normal break-words">
                      <span className="uppercase text-xs tracking-wide mr-2  block mb-1">{t.correctAnswer}:</span>
                      <div className={cn("p-3 rounded-lg border", correctStyle)}><LatexText text={error.correct} /></div>
                    </div>
                    {error.explanation && (
                      <div className="text-xs font-bold text-foreground whitespace-normal break-words pt-2 border-t border-border/50 text-left">
                        <span className="uppercase text-xs tracking-wide mr-2  block mb-1">{t.explanation}:</span>
                        <div className="italic opacity-80 leading-relaxed"><LatexText text={error.explanation} /></div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
        {hasMore && <Button onClick={() => setLimit(limit + PAGE)}>{uiMessage(lang, 'pagination.more')}</Button>}
      </ScrollArea>
    </DialogContent>
  );
}
