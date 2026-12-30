'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory } from './use-history';
import { useRoadmapChecks } from './use-roadmap-checks';
import { calculateDashboardStats } from '@/lib/stats-utils';
import type { TranslationSet } from '@/lib/translations';
import type { Language, QuizHistoryItem } from '@/lib/types';

type ReportDialog =
  | { kind: 'select'; uid: string }
  | { kind: 'preview'; uid: string; rows: QuizHistoryItem[] };

export function useProfileReport(user: { uid: string } | null, t: TranslationSet, lang: Language) {
  const [dialog, setDialog] = useState<ReportDialog | null>(null);
  const isReportSelectOpen = dialog?.kind === 'select' && dialog.uid === user?.uid;
  const preview = dialog?.kind === 'preview' && dialog.uid === user?.uid ? dialog : null;
  const isReportViewOpen = preview !== null;
  const reportOpen = isReportSelectOpen || isReportViewOpen;
  // Preview, copy and print share the frozen selection. Only the selector needs live rows.
  const historyPage = useHistory(isReportSelectOpen ? 'immediate' : 'off');
  const history = historyPage.items;
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const { roadmapStatus } = useRoadmapChecks(reportOpen ? user?.uid : undefined);

  const [reportSearchQuery, setReportSearchQuery] = useState('');
  const [reportSortOrder, setReportSortOrder] = useState<'recent' | 'alphabetical'>('recent');

  useEffect(() => {
    setSelectedSessionIds([]);
    setDialog(null);
    setReportSearchQuery('');
  }, [user?.uid]);

  const selectedIds = useMemo(() => new Set(selectedSessionIds), [selectedSessionIds]);
  const selectedRows = useMemo(() => preview?.rows ?? history.filter(row => row.id && selectedIds.has(row.id)), [preview, history, selectedIds]);
  const missingCount = selectedIds.size - selectedRows.length;
  const keepAvailable = () => setSelectedSessionIds(selectedRows.flatMap(row => row.id ? [row.id] : []));
  const reportStats = useMemo(() => preview ? calculateDashboardStats(preview.rows, t, lang) : null, [preview, t, lang]);

  const uid = user?.uid;
  const openSelection = useCallback(() => {
    if (!uid) return;
    setSelectedSessionIds([]);
    setReportSearchQuery('');
    setDialog({ kind: 'select', uid });
  }, [uid]);
  const closeReport = () => {
    setDialog(null);
    setSelectedSessionIds([]);
  };
  const generateReport = () => {
    if (!user || !isReportSelectOpen || historyPage.loading || historyPage.error || missingCount || !selectedRows.length) return false;
    // Preview, copy and print must describe the same rows even if a live page changes.
    setDialog({ kind: 'preview', uid: user.uid, rows: selectedRows });
    return true;
  };

  const filteredReportHistory = useMemo(() => {
    if (!isReportSelectOpen) return [];
    let result = history.filter(session => !!session.id);

    const lowerQuery = reportSearchQuery.trim().toLowerCase();
    if (lowerQuery) {
      result = result.filter(h => {
        const topic = lang === 'vi' ? (h.config.topicVi || h.config.topic) : (h.config.topicEn || h.config.topic);
        return topic.toLowerCase().includes(lowerQuery);
      });
    }

    if (reportSortOrder === 'alphabetical') {
      const collator = new Intl.Collator(lang === 'vi' ? 'vi-VN' : 'en-US');
      result.sort((a, b) => {
        const topicA = lang === 'vi' ? (a.config.topicVi || a.config.topic) : (a.config.topicEn || a.config.topic);
        const topicB = lang === 'vi' ? (b.config.topicVi || b.config.topic) : (b.config.topicEn || b.config.topic);
        return collator.compare(topicA, topicB);
      });
    }

    return result;
  }, [isReportSelectOpen, history, reportSearchQuery, reportSortOrder, lang]);

  return {
    historyPage, isReportSelectOpen, isReportViewOpen, openSelection, closeReport, generateReport, selectedCount: selectedIds.size, availableCount: selectedRows.length, missingCount, keepAvailable,
    selectedSessionIds, isSelected: (id: string) => selectedIds.has(id), setSelectedSessionIds, roadmapStatus, reportSearchQuery, setReportSearchQuery,
    reportSortOrder, setReportSortOrder, reportStats, filteredReportHistory,
  };
}
