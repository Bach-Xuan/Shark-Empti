"use client";
import { learningNotices } from '@/lib/i18n/learning-notices';
import { useUser } from '@/firebase';
import { useCopyFeedback } from '@/hooks/use-copy-feedback';
import { showUnexpectedErrorToast } from '@/lib/error-toast';
import { uiMessage } from '@/lib/i18n';
import { useRoadmapChecks } from '@/hooks/use-roadmap-checks';
import { LatexText } from '@/components/latex-text';
import { UiText } from "@/components/ui-text";
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import type { SaveNote } from '@/firebase/firestore/note-version';
import { useNoteDraft } from '@/hooks/use-note-draft';
import { NOTES_MAX_LENGTH } from '@/lib/data-limits';
import { toast } from '@/hooks/use-toast';
import { roundedPercent } from '@/lib/arena-scoring';
import { newestFirst, calculateDashboardStats } from '@/lib/stats-utils';
import { BaseViewProps, QuizHistoryItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { AlertCircle, BookOpen, BrainCircuit, Check, Copy, History, Info, LayoutDashboard, Map, Pencil, SearchX, Sigma, Sparkles, Star, StickyNote, Target, TrendingUp, Zap } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { DashboardCharts } from './dashboard-charts';
import FeatureHelp from './feature-help';
import { LatexQuickToolbar } from '@/components/latex-toolbar';
import { DashboardInsightList, DashboardMetricCard } from './dashboard-cards';
import { AttemptHistory, ErrorHistory } from './dashboard-history';

interface DashboardViewProps extends BaseViewProps {
  history: QuizHistoryItem[];
  notesReady: boolean;
  personalNotes: string;
  notesRevision: number;
  onNotesChange: SaveNote;
  stats?: ReturnType<typeof calculateDashboardStats>;
  onFixWeakness?: (concept: string, type: 'practice' | 'flashcards', topicId?: string) => void;
}

export default function DashboardView({ t, history, lang, personalNotes, notesRevision, notesReady, onNotesChange, onFixWeakness, stats }: DashboardViewProps) {
  const { user } = useUser();
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const savingNotes = useRef(false);
  const draft = useNoteDraft(personalNotes, notesRevision, onNotesChange);
  const tempNotesContent = draft.content;
  const { activeCopiedId, copy } = useCopyFeedback();

  const [isAttemptsOpen, setIsAttemptsOpen] = useState(false);
  const [isErrorsOpen, setIsErrorsOpen] = useState(false);
  const [isRoadmapOpen, setIsRoadmapOpen] = useState(false);

  const { roadmapStatus, toggleCheck: saveCheck } = useRoadmapChecks(user?.uid);
  const toggleCheck = (topicId: string, recommendationId: string) => {
    if (!saveCheck(topicId, recommendationId)) {
      toast({ variant: 'destructive', title: learningNotices[lang].roadmapSaveFailed });
    }
  };

  const dashboardStats = useMemo(() => stats === undefined ? calculateDashboardStats(history, t, lang) : stats, [stats, history, t, lang]);

  const ordered = useMemo(() => newestFirst(history), [history]);

  const handleCopySection = useCallback(async (sectionType: 'insights' | 'feedback' | 'notes') => {
    let copyText = "";

    if (sectionType === 'notes') {
      copyText = personalNotes;
    } else if (dashboardStats?.processedGroupedInsights.length) {
      const sectionTitle = sectionType === 'insights' ? t.analyticsHistory : t.recommendations;
      copyText += `${sectionTitle.toUpperCase()}\n\n`;

      dashboardStats.processedGroupedInsights.forEach(group => {
        copyText += `--- ${group.topic.toUpperCase()} ---\n`;
        if (sectionType === 'insights') {
          if (group.strengths.length) copyText += `${t.strengths.toUpperCase()}:\n${group.strengths.map(s => `• ${s}`).join('\n')}\n`;
          if (group.weaknesses.length) copyText += `${t.weaknesses.toUpperCase()}:\n${group.weaknesses.map(w => `• ${w}`).join('\n')}\n`;
        } else {
          copyText += `${t.recommendations.toUpperCase()}:\n${group.recommendations.map(r => `• ${r.text}`).join('\n')}\n`;
        }
        copyText += '\n';
      });
    }

    if (!copyText) return;

    const outcome = await copy(sectionType, copyText.trim());
    if (outcome === 'stale') return;
    if (outcome === 'copied') {
      toast({ title: t.copied });
    } else toast({ variant: 'destructive', title: uiMessage(lang, 'quicknotes.could_not_copy_please_try_again') });
  }, [dashboardStats, t, personalNotes, lang, copy]);

  const handleSaveNotes = async () => {
    if (!notesReady || savingNotes.current) return;
    savingNotes.current = true;
    setIsSavingNotes(true);
    try {
      if (await draft.submit()) { draft.reset(); setIsEditingNotes(false); }
    } catch {
      showUnexpectedErrorToast('APP-NOTES-SAVE-FAILED', 'Notes could not be saved.', {}, lang);
    } finally {
      savingNotes.current = false;
      setIsSavingNotes(false);
    }
  };

  const insertLatex = (type: 'inline' | 'block') => {
    if (!notesReady || savingNotes.current) return;
    const wrapper = type === 'inline' ? '$' : '$$';
    draft.edit(tempNotesContent + wrapper + wrapper);
  };

  const insertSnippet = (snippet: string) => {
    if (!notesReady || savingNotes.current) return;
    draft.edit(tempNotesContent + `$${snippet}$`);
  };

  const getErrorIcon = (errorLabel: string) => {
    const label = errorLabel.toUpperCase();
    if (label === t.carelessMistake.toUpperCase()) return <Zap className="text-primary-foreground w-5 h-5 md:w-10 md:h-10" />;
    if (label === t.conceptError.toUpperCase()) return <BookOpen className="text-primary-foreground w-5 h-5 md:w-10 md:h-10" />;
    if (label === t.reasoningError.toUpperCase()) return <BrainCircuit className="text-primary-foreground w-5 h-5 md:w-10 md:h-10" />;
    if (label === t.misinterpretation.toUpperCase()) return <SearchX className="text-primary-foreground w-5 h-5 md:w-10 md:h-10" />;
    return <TrendingUp className="text-primary-foreground w-5 h-5 md:w-10 md:h-10" />;
  };

  const focusTopics = dashboardStats?.focusTopics ?? [];

  if (!history || history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] md:min-h-[60vh] text-center p-6 md:p-8 border-[4px] md:border-[6px] border-dashed rounded-[2.5rem] md:rounded-[4rem] border-muted-foreground/10 animate-in fade-in zoom-in-95 duration-1000">
        <div className="w-20 h-20 md:w-40 md:h-40 rounded-[2rem] md:rounded-[3rem] bg-muted/30 flex items-center justify-center mb-6 md:mb-10 border-2 md:border-[3px] border-border shadow-duo">
          <History className="w-10 h-10 md:w-20 md:h-20 text-muted-foreground opacity-40" />
        </div>
        <h1 className="text-2xl md:text-6xl font-headline font-black uppercase text-primary mb-4 md:mb-6 tracking-tighter whitespace-normal break-words">{t.noHistory}</h1>
        <p className="max-w-md text-muted-foreground font-black text-xs md:text-2xl uppercase tracking-[0.15em] md:tracking-[0.2em] leading-relaxed  whitespace-normal break-words">
          {t.completeQuizHint}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10 md:gap-24 animate-slide-up-snappy pb-24 px-1 md:px-0 scroll-mt-32">
      <div id="overview-header" className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-6 scroll-mt-32 px-2">
        <h1 className="text-3xl md:text-8xl font-headline font-black text-primary flex items-center gap-3 md:gap-6 uppercase tracking-tighter group whitespace-normal break-words text-left">
          <LayoutDashboard className="w-8 h-8 md:w-20 md:h-20 group-hover:-translate-y-1 transition-transform duration-500 shrink-0" /> {t.dashboard}
          <FeatureHelp
            helpTitle={t.helpTitle}
            title={t.dashboard}
            items={t.dashboardHelp}
            storageKey="shark_help_dashboard_seen"
          />
        </h1>
      </div>

      <div id="overview-metrics" className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 md:gap-12 scroll-mt-32 px-2">
        <DashboardMetricCard
          title={t.totalAttempts}
          value={dashboardStats?.totalAttempts ?? 0}
          icon={<Target className="text-blue-500 w-5 h-5 md:w-12 md:h-12" />}
          onExpand={() => setIsAttemptsOpen(true)}
        />
        <DashboardMetricCard
          title={t.totalErrors}
          value={dashboardStats?.totalErrors ?? 0}
          icon={<AlertCircle className="text-red-500 w-5 h-5 md:w-12 md:h-12" />}
          onExpand={() => setIsErrorsOpen(true)}
        />
        <DashboardMetricCard
          title={t.frequentError}
          value={dashboardStats?.mostFrequentError.toUpperCase() || '---'}
          icon={getErrorIcon(dashboardStats?.mostFrequentError || '')}
          highlight
        />
      </div>

      <p role="note" className="text-sm text-muted-foreground">{learningNotices[lang].estimates}</p>
      <DashboardCharts dashboardStats={dashboardStats} t={t} lang={lang} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-16 px-2">
        <div id="insights-section" className="scroll-mt-32">
          <DashboardInsightList
            title={t.analyticsHistory}
            icon={<Star className="w-5 h-5 md:w-8 md:h-8 fill-current" />}
            data={dashboardStats?.processedGroupedInsights || []}
            type="insights"
            t={t}
            onCopy={() => handleCopySection('insights')}
            isCopied={activeCopiedId === 'insights'}
            onAction={onFixWeakness}
            roadmapStatus={roadmapStatus}
            toggleCheck={toggleCheck}
          />
        </div>
        <div id="recommendations-section" className="scroll-mt-32">
          <DashboardInsightList
            title={t.recommendations}
            icon={<BrainCircuit className="w-5 h-5 md:w-8 md:h-8" />}
            data={dashboardStats?.processedGroupedInsights || []}
            type="feedback"
            t={t}
            onCopy={() => handleCopySection('feedback')}
            isCopied={activeCopiedId === 'feedback'}
            onAction={onFixWeakness}
            onExpandRoadmap={focusTopics.length || dashboardStats?.processedGroupedInsights.length ? () => setIsRoadmapOpen(true) : undefined}
            roadmapStatus={roadmapStatus}
            toggleCheck={toggleCheck}
          />
        </div>
      </div>

      <Card id="notes-section" className="card-duo p-5 md:p-20 border-primary/20 bg-primary/5 mt-4 md:mt-12 shadow-none hover:shadow-[0_20px_0_0_var(--duo-shadow)] scroll-mt-32 mx-2">
        <CardHeader className="px-0 pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4 md:gap-12 mb-6 md:mb-12">
          <CardTitle className="font-headline font-black text-lg md:text-5xl flex items-center gap-3 md:gap-6 text-primary uppercase tracking-tighter whitespace-normal break-words text-left">
            <StickyNote className="w-6 h-6 md:w-16 md:h-16 shrink-0" /> {t.personalNotes}
          </CardTitle>
          <div className="flex gap-2 md:gap-4 shrink-0">
            {!isEditingNotes && personalNotes && (
              <Button aria-label={t.copy} variant="outline" size="sm" onClick={() => handleCopySection('notes')} className="btn-duo font-black h-10 w-10 md:h-14 md:w-14 p-0 rounded-xl md:rounded-2xl border-2 md:border-[3px] flex items-center justify-center bg-card shadow-none">
                {activeCopiedId === 'notes' ? <Check className="w-4 h-4 md:w-6 md:h-6 text-green-500" /> : <Copy className="w-4 h-4 md:w-6 md:h-6" />}
              </Button>
            )}
            {!isEditingNotes && (
              <Button disabled={!notesReady} aria-label={t.edit} variant="outline" size="sm" onClick={() => { draft.reset(); draft.edit(personalNotes); setIsEditingNotes(true); }} className="btn-duo font-black h-10 w-10 md:h-14 md:w-14 p-0 rounded-xl md:rounded-2xl border-2 md:border-[3px] text-primary flex items-center justify-center bg-card shadow-none">
                <Pencil className="w-4 h-4 md:w-6 md:h-6" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {isEditingNotes ? (
            <div className="space-y-4 md:space-y-8 animate-in zoom-in-95 duration-300">
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-1.5 md:gap-2 justify-end mb-[-0.5rem]">
                  <Button variant="ghost" size="sm" onClick={() => insertLatex('inline')} className="h-7 md:h-8 px-2 md:px-3 text-xs font-black bg-muted/50 rounded-lg md:rounded-xl hover:bg-primary/10 transition-all"><UiText id="inlineMath" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => insertLatex('block')} className="h-7 md:h-8 px-2 md:px-3 text-xs font-black bg-muted/50 rounded-lg md:rounded-xl hover:bg-primary/10 transition-all"><UiText id="blockMath" /></Button>
                </div>

                <LatexQuickToolbar onSelect={insertSnippet} />
              </div>

              {draft.conflict && <div>
                <p role="alert">{uiMessage(lang, 'quicknotes.conflict')}</p>
                <Button type="button" variant="outline" disabled={isSavingNotes || !notesReady} onClick={draft.reload}>{uiMessage(lang, 'quicknotes.reload')}</Button>
              </div>}
              <Textarea
                disabled={isSavingNotes || !notesReady}
                className="min-h-[120px] md:min-h-[300px] bg-background border-2 md:border-[4px] border-primary/20 rounded-xl md:rounded-[2.5rem] focus:ring-4 md:ring-[10px] focus:ring-primary/5 font-bold p-4 md:p-10 text-xs md:text-2xl shadow-inner transition-all"
                aria-label={t.personalNotes} placeholder={t.notesPlaceholder}
                value={tempNotesContent} maxLength={NOTES_MAX_LENGTH}
                onChange={(e) => draft.edit(e.target.value)}
              />

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 md:gap-6">
                <p className="text-xs font-black text-muted-foreground uppercase tracking-wide flex items-center gap-1.5 md:gap-3">
                  <Sigma className="w-2.5 h-2.5 md:w-5 md:h-5" /> {t.latexHelp}
                </p>
                <div className="flex gap-3 md:gap-4 justify-end">
                  <Button disabled={isSavingNotes} variant="ghost" onClick={() => { draft.reset(); setIsEditingNotes(false); }} className="btn-duo rounded-xl md:rounded-2xl px-6 md:px-8 h-9 md:h-14 text-xs font-black uppercase tracking-wide bg-card">{t.cancel}</Button>
                  <Button disabled={isSavingNotes || !notesReady} onClick={handleSaveNotes} className="btn-duo bg-primary text-primary-foreground rounded-xl md:rounded-2xl px-8 md:px-16 h-9 md:h-14 text-xs font-black uppercase tracking-wide border-2 md:border-[3px] border-white/20 shadow-none">{draft.conflict ? uiMessage(lang, 'quicknotes.overwrite') : t.save}</Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="min-h-[80px] md:min-h-[250px] bg-background/50 p-5 md:p-16 rounded-xl md:rounded-[3rem] border-2 md:border-[4px] border-dashed border-primary/20 italic text-muted-foreground text-xs md:text-2xl font-bold leading-relaxed shadow-inner animate-in fade-in duration-500 overflow-y-auto">
              {personalNotes ? <LatexText text={personalNotes} /> : t.notesPlaceholder}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isRoadmapOpen} onOpenChange={setIsRoadmapOpen}>
        <DialogContent className="max-w-7xl w-[95vw] rounded-[2rem] border-[4px] border-border shadow-2xl p-0 overflow-hidden bg-background">
          <div className="bg-primary p-6 md:p-10 text-primary-foreground border-b-[4px] border-border relative">
             <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <DialogTitle className="text-2xl md:text-5xl font-headline font-black uppercase tracking-tight flex items-center gap-4 text-left">
                    <Map className="w-8 h-8 md:w-16 md:h-16" /> {t.studyRoadmap}
                  </DialogTitle>
                  <p className="text-xs font-black uppercase tracking-wide opacity-80 text-left">{t.appTagline}</p>
                </div>
             </div>
             <Sparkles className="absolute bottom-4 right-10 w-20 h-20 text-white/10" />
          </div>

          <ScrollArea className="max-h-[70vh] p-6 md:p-10 custom-scrollbar">
            <div className="space-y-12 pb-10">
              <div className="space-y-6">
                <h3 className="text-lg md:text-3xl font-headline font-black text-primary uppercase tracking-tight flex items-center gap-3 border-b-4 border-primary/10 pb-4 text-left">
                  <Zap className="w-6 h-6 md:w-10 md:h-10 fill-current" /> {t.focusRecommendations}
                </h3>

                {focusTopics.length > 0 ? (
                  <div className="space-y-4">
                    <p className="text-xs md:text-sm font-black text-muted-foreground uppercase tracking-wide px-2 italic text-left">
                      {t.topTopicsWithErrors}:
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {focusTopics.map((topic, idx) => (
                        <Card key={idx} className="card-duo p-6 md:p-8 bg-red-500/5 border-red-500/20 hover:border-red-500/40 transition-all flex flex-col justify-between gap-6 shadow-none h-full">
                           <div className="space-y-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-red-500/20 flex items-center justify-center font-black text-red-600 text-xs shrink-0">#{idx+1}</div>
                                <h4 className="font-black text-base md:text-xl text-foreground uppercase tracking-tight leading-tight text-left"><LatexText text={topic.topic} /></h4>
                              </div>
                              <div className="space-y-1.5 pl-11">
                                 <div className="flex items-center gap-1.5 text-xs font-black text-red-600 uppercase tracking-wide">
                                   <AlertCircle className="w-3.5 h-3.5" /> {t.errorRate}: {roundedPercent(topic.errorCount, topic.totalQuestions)}%
                                 </div>
                                 <p className="text-xs font-black text-muted-foreground uppercase tracking-wide">
                                   {topic.errorCount} {uiMessage(lang, "dashboardview.errors")} / {topic.totalQuestions} {uiMessage(lang, "dashboardview.total")}
                                 </p>
                              </div>
                           </div>
                           <Button
                             onClick={() => { setIsRoadmapOpen(false); if(onFixWeakness) onFixWeakness(topic.topic, 'practice', topic.topicId); }}
                             className="btn-duo bg-destructive text-destructive-foreground h-12 md:h-14 rounded-xl font-black uppercase text-xs tracking-wide w-full mt-4"
                           >
                             <Zap className="w-4 h-4 mr-2" /> {t.fixMyWeakness}
                           </Button>
                        </Card>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="p-8 md:p-12 bg-muted/20 border-4 border-dashed border-border rounded-[2rem] text-center">
                    <Info className="w-10 h-10 md:w-16 md:h-16 mx-auto mb-4 text-muted-foreground opacity-50" />
                    <p className="font-black uppercase tracking-widest text-xs md:text-lg text-muted-foreground max-w-md mx-auto leading-relaxed">
                      {t.insufficientDataForFocus}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-8">
                <h3 className="text-lg md:text-3xl font-headline font-black text-primary uppercase tracking-tight flex items-center gap-3 border-b-4 border-primary/10 pb-4 text-left">
                  <History className="w-6 h-6 md:w-10 md:h-10" /> {t.studyRoadmap}
                </h3>

                <div className="relative pl-6 md:pl-10 space-y-12">
                   <div className="absolute left-2 md:left-3.5 top-0 bottom-0 w-1.5 md:w-2 bg-muted/50 rounded-full" />

                   {dashboardStats?.processedGroupedInsights.map((group, gIdx) => {
                      const topicChecks = roadmapStatus[group.topicId] || {};
                      const isTopicDone = group.recommendations.length > 0 && group.recommendations.every(rec => !!topicChecks[rec.id]);

                      return (
                        <div key={group.topicId} className="relative group/topic animate-in slide-in-from-left-4 duration-500" style={{ animationDelay: `${gIdx * 100}ms` }}>
                          <div className={cn(
                            "absolute -left-[1.85rem] md:-left-[2.85rem] top-0 w-8 h-8 md:w-12 md:h-12 rounded-full border-[4px] md:border-[6px] z-10 flex items-center justify-center transition-all duration-500",
                            isTopicDone ? "bg-green-500 border-green-200 scale-110 shadow-lg" : "bg-card border-muted-foreground/20"
                          )}>
                            {isTopicDone ? <Check className="text-white w-4 h-4 md:w-6 md:h-6 stroke-[3.5px]" /> : <div className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-muted-foreground/40" />}
                          </div>

                          <div className="space-y-6">
                            <div className="flex flex-col gap-1 text-left">
                              <h4 className={cn(
                                "font-headline font-black text-lg md:text-3xl uppercase tracking-tight transition-all",
                                isTopicDone ? "line-through text-muted-foreground" : "text-foreground"
                              )}>
                                <LatexText text={group.topic} />
                              </h4>
                              {isTopicDone && (
                                <span className="text-xs font-black uppercase text-green-500 tracking-wide animate-pulse"><UiText id="completed" /></span>
                              )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                               {group.recommendations.map(rec => (
                                  <label
                                    key={rec.id}
                                    className={cn(
                                      "flex items-start gap-4 p-4 md:p-6 rounded-xl md:rounded-2xl border-2 transition-all group/rec cursor-pointer active:translate-y-0.5",
                                      topicChecks[rec.id]
                                        ? "bg-muted/10 border-border opacity-60"
                                        : "bg-card border-primary/5 hover:border-primary/20 hover:shadow-md"
                                    )}
                                  >
                                    <div className="mt-1 shrink-0">
                                      <Checkbox
                                        checked={!!topicChecks[rec.id]}
                                        onCheckedChange={() => toggleCheck(group.topicId, rec.id)}
                                        aria-label={rec.text}
                                        className="w-5 h-5 md:w-6 md:h-6 border-2"
                                      />
                                    </div>
                                    <p className={cn(
                                      "text-xs md:text-lg font-bold leading-relaxed transition-all text-left",
                                      topicChecks[rec.id] ? "line-through text-muted-foreground italic" : "text-foreground"
                                    )}>
                                      <LatexText text={rec.text} />
                                    </p>
                                  </label>
                               ))}
                            </div>
                          </div>
                        </div>
                      );
                   })}
                </div>
              </div>
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      <Dialog open={isAttemptsOpen} onOpenChange={setIsAttemptsOpen}>
        {isAttemptsOpen && <AttemptHistory history={ordered} lang={lang} t={t} />}
      </Dialog>
      <Dialog open={isErrorsOpen} onOpenChange={setIsErrorsOpen}>
        {isErrorsOpen && <ErrorHistory history={ordered} lang={lang} t={t} />}
      </Dialog>
    </div>
  );
}
