'use client';
import { memo } from 'react';
import { BrainCircuit, History } from 'lucide-react';
import { Card, CardHeader, CardTitle } from './ui/card';
import { UiText } from './ui-text';
import { SkillSummary } from './skill-summary';
import { useIsMobile } from '@/hooks/use-mobile';
import type { BaseViewProps } from '@/lib/types';
import type { calculateDashboardStats } from '@/lib/stats-utils';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar, RadarChart, ResponsiveContainer,
} from 'recharts';


const CustomRadarTick = (props: { x?: number; y?: number; payload?: { value?: string }; textAnchor?: 'start' | 'middle' | 'end' | 'inherit' }) => {
  const { x, y, payload, textAnchor } = props;
  const label = payload?.value ?? '';
  const lines = label.split(' ').reduce<string[]>((parts, word) => {
    const last = parts.length - 1;
    if (last < 0 || parts[last].length + word.length > 10) parts.push(word);
    else parts[last] += ' ' + word;
    return parts;
  }, []);

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        textAnchor={textAnchor}
        fill="hsl(var(--foreground))"
        className="text-xs font-black uppercase font-headline"
      >
        {lines.map((line, i) => (
          <tspan key={i} x={0} y={4 + (i - (lines.length - 1) / 2) * 14}>{line.toUpperCase()}</tspan>
        ))}
      </text>
    </g>
  );
};

type Props = Pick<BaseViewProps, 't' | 'lang'> & {
  dashboardStats: ReturnType<typeof calculateDashboardStats>;
};

export const DashboardCharts = memo(function DashboardCharts({ dashboardStats, lang, t }: Props) {
  const isMobile = useIsMobile();
  const radarData = isMobile
    ? dashboardStats?.radarData.map((row, index) => ({ ...row, subject: String(index + 1) }))
    : dashboardStats?.radarData;
  const complete = radarData?.every(metric => metric.A !== null);
  const sideMargin = isMobile ? 42 : 90;
  const largest = Math.max(1, ...(dashboardStats?.barData.map(row => row.count) ?? []));

  return (
    <div id="charts-section" className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-16 scroll-mt-32 px-2">
      <Card className="card-duo p-4 md:p-12 group border-primary/20 shadow-none hover:shadow-[0_20px_0_0_var(--duo-shadow)] overflow-hidden">
        <CardHeader className="px-0 pt-0 mb-4 md:mb-8">
          <CardTitle className="font-headline font-black text-sm md:text-3xl flex items-center gap-2.5 md:gap-4 uppercase tracking-tighter text-foreground whitespace-normal break-words text-left">
            <div className="w-8 h-8 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-primary/10 flex items-center justify-center border-2 border-primary/20 transition-transform group-hover:-translate-y-1 shrink-0">
              <BrainCircuit className="w-5 h-5 md:w-7 md:h-7 text-primary" />
            </div>
            {t.learningSkillsChart}
          </CardTitle>
        </CardHeader>
        {complete ? <div className="h-[260px] sm:h-[320px] relative">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart
              cx="50%"
              cy="50%"
              outerRadius="85%"
              data={radarData}
              margin={{ top: 40, right: sideMargin, bottom: 40, left: sideMargin }}
            >
              <PolarGrid stroke="hsl(var(--muted-foreground))" strokeWidth={1} opacity={0.15} />
              <PolarAngleAxis dataKey="subject" tick={<CustomRadarTick />} />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Radar
                name={t.learningSkillsChart}
                dataKey="A"
                isAnimationActive={false}
                stroke="hsl(var(--primary))"
                strokeWidth={isMobile ? 4 : 8}
                fill="hsl(var(--primary))"
                fillOpacity={0.6}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div> : dashboardStats ? <p className="mb-4 text-sm text-muted-foreground">
          {lang === 'vi' ? 'Biểu đồ sẽ hiện khi cả sáu kỹ năng đều có điểm.' : 'The chart appears once all six skills have scores.'}
        </p> : <UiText id="noData" />}
        {dashboardStats && <SkillSummary scores={dashboardStats.radarData} lang={lang} numbered={isMobile && complete} />}
      </Card>

      <Card className="card-duo p-4 md:p-12 group border-primary/20 shadow-none hover:shadow-[0_20px_0_0_var(--duo-shadow)] overflow-hidden">
        <CardHeader className="px-0 pt-0 mb-4 md:mb-8">
          <CardTitle className="font-headline font-black text-sm md:text-3xl flex items-center gap-2.5 md:gap-4 uppercase tracking-tighter text-foreground whitespace-normal break-words text-left">
            <div className="w-8 h-8 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-primary/10 flex items-center justify-center border-2 border-primary/20 transition-transform group-hover:-translate-y-1 shrink-0">
              <History className="w-5 h-5 md:w-7 md:h-7 text-primary" />
            </div>
            {t.errorStats}
          </CardTitle>
        </CardHeader>
        {dashboardStats?.totalErrors === 0 && (
          <p className="mb-5 text-sm text-muted-foreground">{t.noMistakesToPractice}</p>
        )}
        <dl className="space-y-5 md:space-y-8">
          {dashboardStats?.barData.map(({ name, count }) => (
            <div key={name} className="grid grid-cols-[1fr_auto] items-baseline gap-2">
              <dt className="break-words text-sm font-bold">{name}</dt>
              <dd className="contents">
                <span className="font-bold tabular-nums">{count}</span>
                <div aria-hidden="true" className="col-span-2 h-3 rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${100 * count / largest}%` }} />
                </div>
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
});
