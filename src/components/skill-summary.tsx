import type { Language } from '@/lib/types';
import type { SkillScores } from '@/lib/skill-scores';
import { scoreAlert } from './score-style';
import { cn } from '@/lib/utils';

type Props = { scores: SkillScores; lang: Language };

export function EvidenceNote({ scores, lang }: Props) {
  const vi = lang === 'vi';
  const groups = [
    ['unobserved', vi ? 'Chưa có bằng chứng' : 'No direct evidence'],
    ['provisional', vi ? 'Ít bằng chứng' : 'Limited evidence'],
    ['legacy', vi ? 'Ước tính cũ, chưa có chỉ số câu' : 'Legacy estimate without question references'],
  ] as const;
  const notes = groups.flatMap(([status, label]) => {
    const subjects = scores.filter(row => row.status === status).map(row =>
      row.observations ? `${row.subject} (${row.observations})` : row.subject);
    return subjects.length ? [<li key={status}><strong>{label}</strong> — {subjects.join(', ')}</li>] : [];
  });
  if (!notes.length) return null;
  return <aside role="note" className="mt-4 space-y-1 border-l-4 border-amber-500 pl-3 text-left text-sm leading-relaxed text-foreground print:text-black">
    <ul>{notes}</ul>
    {scores.some(row => row.status === 'provisional') && <p>{vi
      ? 'Số trong ngoặc là số câu làm bằng chứng. Ít câu không làm giảm điểm.'
      : 'Numbers in parentheses count supporting questions. Small samples do not lower scores.'}</p>}
  </aside>;
}

export function SkillSummary({ scores, lang, numbered = false }: Props & { numbered?: boolean }) {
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
            <span>{A === null ? 'N/A' : A.toLocaleString(lang, { maximumFractionDigits: 1 }) + '/100'}</span>
            {alert && <span className="block text-xs">{alert.label[lang]}</span>}
          </dd>
        </div>;
      })}
    </dl>
    <EvidenceNote scores={scores} lang={lang} />
  </section>;
}
