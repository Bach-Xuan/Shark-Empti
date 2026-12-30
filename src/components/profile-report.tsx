'use client';
import { PageControls } from '@/components/page-controls';
import dynamic from 'next/dynamic';
import { ReportSelectionRow } from '@/components/report-selection-row';
import { useProfileReport } from '@/hooks/use-profile-report';
import { copyTextToClipboard } from '@/lib/clipboard';
import { uiMessage } from '@/lib/i18n';
import { LatexText } from '@/components/latex-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from '@/hooks/use-toast';
import { translations } from '@/lib/translations';
import { cn } from '@/lib/utils';
import { AlertCircle, ArrowRight, BrainCircuit, CheckCircle2, Circle, Clock, Copy, Download, FileText, Filter, Search, Sparkles, X } from 'lucide-react';
import { SkillSummary } from '@/components/skill-summary';
import { emptyReportMessage, learningNotices } from '@/lib/i18n/learning-notices';
import { useEffect, useMemo, useState } from 'react';
import type { Language } from '@/lib/types';
import type { RefObject } from 'react';

const ProfilePrintReport = dynamic(() => import('@/components/profile-print-report').then(module => module.ProfilePrintReport), { ssr: false });

type ReportProps = {
  user: { uid: string; displayName: string | null };
  lang: Language;
  request: number;
  reportTrigger: RefObject<HTMLButtonElement | null>;
};

export default function ProfileReport({ user, lang, request, reportTrigger }: ReportProps) {
  const t = translations[lang];
  const [printStatus, setPrintStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const {
    historyPage, isReportSelectOpen, isReportViewOpen, openSelection, closeReport, generateReport,
    selectedCount, availableCount, missingCount, keepAvailable, isSelected: isSessionSelected, setSelectedSessionIds, roadmapStatus, reportSearchQuery,
    setReportSearchQuery, reportSortOrder, setReportSortOrder, reportStats, filteredReportHistory,
  } = useProfileReport(user, t, lang);
  const sessionDateFormatter = useMemo(() => isReportSelectOpen
    ? new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }) : null, [isReportSelectOpen, lang]);
  const reportHasNoHistory = historyPage.items.length === 0 && !historyPage.hasMore && historyPage.invalidRecords === 0;
  const showReportEmpty = !historyPage.loading && !historyPage.error && filteredReportHistory.length === 0
    && (reportHasNoHistory || historyPage.items.length > 0);

  // Opening is idempotent, including when Strict Mode replays mount effects.
  useEffect(() => { openSelection(); }, [request, openSelection]);

  const toggleSessionSelection = (sessionId: string) => {
    setSelectedSessionIds(prev =>
      prev.includes(sessionId) ? prev.filter(id => id !== sessionId) : [...prev, sessionId]
    );
  };

  const handleGenerateReport = () => {
    if (!generateReport()) {
      toast({
        variant: "destructive",
        title: t.noTopicsSelected,
      });
      return;
    }
    setPrintStatus('loading');
  };

  const handlePrintReport = () => {
    if (printStatus !== 'ready' || !document.querySelector('.profile-print-report')) return;
    window.print();
  };

  const copyReportToClipboard = async () => {
    const reportEl = document.getElementById('report-content');
    if (reportEl) {
      const text = reportEl.innerText;
      if (await copyTextToClipboard(text)) {
        toast({ title: t.copied });
      } else toast({ variant: 'destructive', title: uiMessage(lang, 'quicknotes.could_not_copy_please_try_again') });
    }
  };

  return (
    <>
      {/* Report Selection Dialog */}
      <Dialog open={isReportSelectOpen} onOpenChange={open => { if (!open) closeReport(); }}>
        <DialogContent onCloseAutoFocus={event => {
          event.preventDefault();
          if (!isReportViewOpen) reportTrigger.current?.focus();
        }} className="max-w-3xl w-[95vw] rounded-[2.5rem] border-[4px] shadow-2xl p-6 md:p-10 bg-card overflow-y-auto flex flex-col max-h-[90vh]">
          <DialogHeader className="shrink-0 mb-4">
            <DialogTitle className="text-2xl md:text-3xl font-headline font-black text-primary uppercase tracking-tight flex items-center gap-3">
              <FileText className="w-8 h-8" /> {t.selectSessions}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6 flex-1 flex flex-col min-h-fit">
            {/* Filter & Search Bar */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 shrink-0">
              <div className="relative group">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                <Input
                  aria-label={t.searchSessions}
                  placeholder={t.searchSessions}
                  value={reportSearchQuery}
                  onChange={(e) => setReportSearchQuery(e.target.value)}
                  className="h-12 pl-10 rounded-xl border-2 border-border focus:ring-4 focus:ring-primary/5 transition-all bg-muted/10 font-bold"
                />
              </div>
              <div className="flex items-center gap-3">
                <Filter className="w-4 h-4 text-primary shrink-0" />
                <Select value={reportSortOrder} onValueChange={value => { if (value === 'recent' || value === 'alphabetical') setReportSortOrder(value); }}>
                  <SelectTrigger aria-label={t.sortBy} className="h-12 rounded-xl border-2 border-border font-black text-xs uppercase tracking-wide bg-muted/10">
                    <SelectValue placeholder={t.sortBy} />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-2 shadow-2xl">
                    <SelectItem value="recent" className="font-black uppercase text-xs">{t.recent?.toUpperCase()}</SelectItem>
                    <SelectItem value="alphabetical" className="font-black uppercase text-xs">{t.alphabetical?.toUpperCase()}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <ScrollArea className="flex-1 min-h-36 border-4 border-border rounded-3xl p-4 bg-muted/5 shadow-inner">
              <div className="grid grid-cols-1 gap-3">
                {sessionDateFormatter && filteredReportHistory.map((item) => {
                  const date = sessionDateFormatter.format(item.date);
                  const topic = lang === 'vi' ? (item.config.topicVi || item.config.topic) : (item.config.topicEn || item.config.topic);
                  const isSelected = isSessionSelected(item.id!);

                  return (
                    <ReportSelectionRow
                      key={item.id}
                      checked={isSelected}
                      onToggle={() => toggleSessionSelection(item.id!)}
                      label={`${topic} — ${date}`}
                      className={cn(
                        "flex items-center gap-4 p-4 md:p-6 rounded-2xl border-2 transition-all cursor-pointer group/item",
                        isSelected ? "bg-primary/10 border-primary shadow-xs translate-x-1" : "bg-card border-border/50 hover:border-primary/30 hover:translate-x-0.5"
                      )}
                    >
                      <div className="flex-1 min-w-0 space-y-1">
                        <span className="font-black text-xs md:text-xl uppercase tracking-tight block truncate text-foreground group-hover/item:text-primary transition-colors">
                          <LatexText text={topic} />
                        </span>
                        <div className="flex items-center gap-3 text-muted-foreground">
                           <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide">
                             <Clock className="w-3 h-3" />
                             {date}
                           </div>
                           <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-primary">
                             <CheckCircle2 className="w-3 h-3" />
                             {item.quizResults.filter(r => r.isCorrect).length}/{item.quizResults.length}
                           </div>
                        </div>
                      </div>
                    </ReportSelectionRow>
                  );
                })}
                {showReportEmpty && (
                  <div className="text-center py-20 text-muted-foreground flex flex-col items-center gap-4">
                    <Search aria-hidden="true" className="w-12 h-12" />
                    <p className="font-black uppercase tracking-widest text-xs md:text-sm" role="status">{reportHasNoHistory ? t.noHistory : uiMessage(lang, 'profile.no_matching_sessions')}</p>
                  </div>
                )}
              </div>
              <PageControls lang={lang} {...historyPage} />
            </ScrollArea>

            {missingCount > 0 && <div className="space-y-2 text-sm">
              <p role="status">{lang === 'vi'
                ? `Đã tải ${availableCount}/${selectedCount} bài đã chọn. Còn ${missingCount} bài chưa xác nhận. Hãy tải lại các trang hoặc bỏ chọn các bài chưa tải.`
                : `${availableCount} of ${selectedCount} selected sessions are loaded. Reload the missing ${missingCount} or remove them from the selection.`}</p>
              <Button variant="outline" onClick={keepAvailable} disabled={historyPage.loading || Boolean(historyPage.error)}>
                {lang === 'vi' ? 'Chỉ giữ bài đã tải' : 'Keep only loaded sessions'}
              </Button>
            </div>}
            <div className="flex flex-col sm:flex-row gap-4 pt-4 shrink-0">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-muted-foreground px-2 flex-1">
                {selectedCount} {uiMessage(lang, "profile.items_selected")}
              </div>
              <div className="flex flex-wrap gap-2 sm:gap-4">
                <Button variant="ghost" onClick={closeReport} className="btn-duo h-14 px-4 sm:px-8 rounded-xl font-black uppercase text-xs tracking-widest bg-card">{t.cancel}</Button>
                <Button
                  onClick={handleGenerateReport}
                  disabled={historyPage.loading || Boolean(historyPage.error) || missingCount > 0 || selectedCount === 0}
                  className="btn-duo sm:min-w-[200px] h-14 rounded-xl bg-primary text-primary-foreground font-black uppercase text-xs tracking-widest border-4 border-primary/20 shadow-duo"
                >
                  {t.generateReport} <ArrowRight className="ml-2 w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Report View Dialog */}
      {isReportViewOpen && reportStats && <ProfilePrintReport
        stats={reportStats} roadmapStatus={roadmapStatus} name={user.displayName ?? ''}
        issued={new Date().toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })}
        t={t} lang={lang} onStatus={setPrintStatus}
      />}
      <Dialog open={isReportViewOpen} onOpenChange={open => { if (!open) closeReport(); }}>
        <DialogContent onCloseAutoFocus={event => { event.preventDefault(); reportTrigger.current?.focus(); }} className="max-w-5xl w-[95vw] report-panel flex flex-col rounded-[2.5rem] border-[4px] shadow-2xl p-0 overflow-hidden bg-background">
          <div className="flex flex-wrap gap-3 items-center justify-between p-6 md:p-8 bg-card border-b-4 border-border shrink-0">
            <DialogTitle className="text-xl md:text-3xl font-headline font-black text-primary uppercase tracking-tight flex items-center gap-4">
              <FileText className="w-8 h-8" /> {t.academicReport}
            </DialogTitle>
            <div className="flex gap-2 md:gap-4 no-print">
              <Button variant="outline" size="icon" aria-label={t.copy} onClick={copyReportToClipboard} className="h-12 w-12 rounded-xl border-2 hover:bg-primary/10 hover:border-primary/30 transition-all"><Copy className="w-5 h-5 text-primary" /></Button>
              <Button variant="outline" size="icon" aria-label={t.printReport} onClick={handlePrintReport} disabled={printStatus !== 'ready'} className="h-12 w-12 rounded-xl border-2 hover:bg-primary/10 hover:border-primary/30 transition-all"><Download className="w-5 h-5 text-primary" /></Button>
              <Button variant="ghost" size="icon" aria-label={t.back} onClick={closeReport} className="h-12 w-12 rounded-xl border-2"><X className="w-5 h-5" /></Button>
            </div>
          </div>

          {printStatus !== 'ready' && <p role={printStatus === 'error' ? 'alert' : 'status'} className="shrink-0 px-6 text-sm text-muted-foreground">{learningNotices[lang][printStatus === 'error' ? 'printError' : 'printLoading']}</p>}
          <ScrollArea className="min-h-0 flex-1 p-6 md:p-12" id="report-content">
            <div className="space-y-12 max-w-4xl mx-auto bg-white dark:bg-card p-6 md:p-16 rounded-[2rem] border-2 border-border shadow-inner">
              <div className="text-center space-y-6 border-b-4 border-primary/10 pb-10">
                <div className="inline-flex p-4 bg-primary/10 rounded-2xl border-2 border-primary/20 mb-2">
                   <Sparkles className="w-10 h-10 text-primary" />
                </div>
                <h2 className="text-3xl md:text-5xl font-headline font-black text-primary uppercase tracking-tighter">{t.academicReport}</h2>
                <div className="flex flex-col md:flex-row items-center justify-center gap-4 md:gap-12">
                  <div className="flex flex-col items-center">
                    <span className="text-xs font-black uppercase text-muted-foreground tracking-wide">{t.reportFor}</span>
                    <span className="text-xl font-bold">{user.displayName}</span>
                  </div>
                  <div className="flex flex-col items-center">
                    <span className="text-xs font-black uppercase text-muted-foreground tracking-wide">{uiMessage(lang, "profile.date_issued")}</span>
                    <span className="text-xl font-bold">{new Date().toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                  </div>
                </div>
              </div>

              {reportStats && <>
                <p className="text-center font-bold">{t.totalAttempts}: {reportStats.totalAttempts} · {t.totalErrors}: {reportStats.totalErrors}</p>
                <SkillSummary scores={reportStats.radarData} lang={lang} />
              </>}
              {reportStats?.processedGroupedInsights.map((group, i) => {
                const topicChecks = roadmapStatus[group.topicId] || {};
                const completedRecs = group.recommendations.filter(rec => !!topicChecks[rec.id]);
                const pendingRecs = group.recommendations.filter(rec => !topicChecks[rec.id]);

                return (
                  <div key={group.topicId} className="space-y-8 animate-in slide-in-from-bottom-4 duration-500" style={{ animationDelay: `${i * 150}ms` }}>
                    <div className="flex items-center gap-4 border-l-8 border-primary pl-6">
                       <h3 className="text-2xl md:text-4xl font-headline font-black uppercase tracking-tight"><LatexText text={group.topic} /></h3>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                       <Card className="card-duo p-6 md:p-8 bg-green-500/5 border-green-500/20 shadow-none">
                          <h4 className="text-sm md:text-lg font-black text-green-700 uppercase tracking-widest flex items-center gap-2 mb-4">
                            <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 stroke-[3px] shrink-0 mt-0.5" /> {t.strengths}
                          </h4>
                          <ul className="space-y-3">
                            {group.strengths.map((s, idx) => (
                              <li key={idx} className="text-sm md:text-base font-bold italic leading-relaxed flex gap-2">
                                <div className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0 mt-2" />
                                <LatexText text={s} />
                              </li>
                            ))}
                          </ul>
                       </Card>

                       <Card className="card-duo p-6 md:p-8 bg-red-500/5 border-red-500/20 shadow-none">
                          <h4 className="text-sm md:text-lg font-black text-red-700 uppercase tracking-widest flex items-center gap-2 mb-4">
                            <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" /> {t.weaknesses}
                          </h4>
                          <ul className="space-y-3">
                            {group.weaknesses.map((w, idx) => (
                              <li key={idx} className="text-sm md:text-base font-bold italic leading-relaxed flex gap-2">
                                <div className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0 mt-2" />
                                <LatexText text={w} />
                              </li>
                            ))}
                          </ul>
                       </Card>
                    </div>

                    <div className="space-y-6">
                       <h4 className="text-sm md:text-lg font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2 pl-2">
                         <BrainCircuit className="w-6 h-6" /> {t.recommendations}
                       </h4>

                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                         <div className="space-y-3">
                            <span className="text-xs font-black uppercase text-green-600 tracking-wide px-2">{t.completedTasks}</span>
                            {completedRecs.length > 0 ? completedRecs.map(r => (
                              <div key={r.id} className="flex items-start gap-3 p-4 rounded-xl bg-muted/10 border-2 border-green-500/20 opacity-70">
                                <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 stroke-[3.5px] shrink-0 mt-0.5" />
                                <p className="text-xs md:text-sm font-bold line-through"><LatexText text={r.text} /></p>
                              </div>
                            )) : <p className="text-xs italic  px-2">---</p>}
                         </div>

                         <div className="space-y-3">
                            <span className="text-xs font-black uppercase text-orange-600 tracking-wide px-2">{t.pendingTasks}</span>
                            {pendingRecs.length > 0 ? pendingRecs.map(r => (
                              <div key={r.id} className="flex items-start gap-3 p-4 rounded-xl bg-card border-2 border-orange-500/10 shadow-xs">
                                <Circle className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
                                <p className="text-xs md:text-sm font-bold"><LatexText text={r.text} /></p>
                              </div>
                            )) : <p className="text-xs italic  px-2">---</p>}
                         </div>
                       </div>
                    </div>
                  </div>
                );
              })}
              {reportStats?.processedGroupedInsights.length === 0 && (
                <div className="text-center py-20 italic">
                  {emptyReportMessage(reportStats.totalAttempts, lang, t.noHistory)}
                </div>
              )}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}
