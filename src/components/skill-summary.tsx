import type { Language } from '@/lib/types';
import type { SkillScores } from '@/lib/skill-scores';
import { scoreAlert } from './score-style';
import { cn } from '@/lib/utils';

type Props = { scores: SkillScores; lang: Language };

export function EvidenceNote({ scores, lang }: Props) {
  const vi = lang === 'vi';
  const groups = [
    ['oneBand', vi ? 'Giảm 1 bậc' : 'Lowered by 1 band'],
    ['twoBands', vi ? 'Giảm 2 bậc' : 'Lowered by 2 bands'],
    ['provisional', vi ? 'Tạm tính, chưa có quan sát trực tiếp' : 'Provisional, no direct observations'],
  ] as const;
  const notes = groups.flatMap(([key, label]) => {
    const subjects = scores.filter(row => row[key]).map(row =>
      row.count > 1 ? `${row.subject} (${row[key]}/${row.count})` : row.subject);
    return subjects.length ? [<li key={key}><strong>{label}</strong> — {subjects.join(', ')}</li>] : [];
  });
  if (!notes.length) return null;
  return <aside role="note" className="mt-4 space-y-1 border-l-4 border-amber-500 pl-3 text-left text-sm leading-relaxed text-foreground print:text-black">
    <p>{vi ? 'Dữ liệu còn ít nên một số điểm kỹ năng được điều chỉnh. Điểm bài làm giữ nguyên.'
      : 'Limited evidence affected these skill estimates. Quiz scores are unchanged.'}</p>
    <ul>{notes}</ul>
    {scores.some(row => row.count > 1) && <p>{vi ? 'Trong ngoặc là số bài bị ảnh hưởng trên tổng số bài có điểm kỹ năng đó.'
      : 'Parentheses show affected attempts out of those scored for each skill.'}</p>}
  </aside>;
}

export function SkillSummary({ scores, lang, numbered = false }: Props & { numbered?: boolean }) {
  if (!scores.some(row => row.A !== null)) return null;
  const title = lang === 'vi' ? 'Điểm kỹ năng ước tính' : 'Estimated skill scores';
  return <section className="text-left" aria-label={title}>
    <h3 className="mb-3 font-bold text-foreground">{title}</h3>
    <dl className="grid gap-2 sm:grid-cols-2">
      {scores.map(({ subject, A }, index) => {
        const alert = scoreAlert(A);
        return <div key={subject} className={cn('flex items-center justify-between gap-2 rounded-xl border p-3',
          alert?.panel ?? 'border-border bg-muted/30 text-foreground')}>
          <dt className="text-sm font-medium">
            {numbered && <span className="mr-2 font-bold tabular-nums">{index + 1}.</span>}
            {subject}
          </dt>
          <dd className="shrink-0 text-right font-bold tabular-nums">
            <span>{A === null ? '—' : A.toLocaleString(lang, { maximumFractionDigits: 1 }) + '/100'}</span>
            {alert && <span className="block text-xs">{alert.label[lang]}</span>}
          </dd>
        </div>;
      })}
    </dl>
    <EvidenceNote scores={scores} lang={lang} />
  </section>;
}
