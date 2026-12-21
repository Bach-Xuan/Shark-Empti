'use client';

import { useId } from 'react';
import { MessageSquare, Sparkles } from 'lucide-react';
import { LatexText } from '@/components/latex-text';
import { uiMessage } from '@/lib/i18n';
import type { Flashcard, Language } from '@/lib/types';
import { cn } from '@/lib/utils';

type Props = { card: Flashcard; lang: Language; isFlipped: boolean; onFlip: () => void };

export function FlashcardFace({ card, lang, isFlipped, onFlip }: Props) {
  const cardId = useId();
  return (
    <div className="relative h-[300px] sm:h-[400px] md:h-[500px] perspective-2000">
      <div className="w-full h-full transition-all duration-300 hover:-translate-y-2">
        <button type="button" aria-pressed={isFlipped} aria-describedby={`${cardId}-${isFlipped ? 'back' : 'front'}`} aria-label={isFlipped ? uiMessage(lang, "playgroundview.reverse") : uiMessage(lang, "playgroundview.tap_to_reveal")}
          onClick={onFlip}
          className={cn(
            "w-full h-full relative preserve-3d transition-transform duration-700 cursor-pointer rounded-[1.2rem] md:rounded-[3rem] focus-visible:outline-4 focus-visible:outline-primary focus-visible:outline-offset-4",
            isFlipped && "rotate-y-180"
          )}
        >
          {/* Front Side */}
          <span aria-hidden={isFlipped} className="absolute inset-0 backface-hidden p-6 md:p-12 flex flex-col items-center justify-center text-center bg-card border-[3px] md:border-[5px] border-border rounded-[1.2rem] md:rounded-[3rem] shadow-duo group">
            <span className="w-10 h-10 md:w-16 md:h-16 rounded-xl md:rounded-[1.2rem] bg-primary/10 flex items-center justify-center border-[2px] md:border-[3px] border-primary/20 shrink-0 mb-4 md:mb-6 group-hover:scale-110 transition-transform">
              <MessageSquare className="w-5 h-5 md:w-8 md:h-8 text-primary" />
            </span>
            <span className="flex-1 flex flex-col w-full min-h-0 overflow-y-auto custom-scrollbar px-2">
              <span id={`${cardId}-front`} className="my-auto break-words text-lg sm:text-2xl md:text-3xl font-headline font-black leading-tight text-foreground uppercase tracking-tight">
                <LatexText text={card.front} />
              </span>
            </span>
            <span className="text-xs font-black uppercase tracking-wide text-muted-foreground  animate-pulse mt-3 md:mt-4">
              {uiMessage(lang, "playgroundview.tap_to_reveal")}
            </span>
          </span>

          {/* Back Side */}
          <span aria-hidden={!isFlipped} className="absolute inset-0 backface-hidden rotate-y-180 p-6 md:p-12 flex flex-col items-center justify-center text-center bg-primary/5 border-[3px] md:border-[5px] border-primary/30 rounded-[1.2rem] md:rounded-[3rem] shadow-duo">
            <span className="w-10 h-10 md:w-16 md:h-16 rounded-xl md:rounded-[1.2rem] bg-primary/20 flex items-center justify-center border-[2px] md:border-[3px] border-primary/30 shrink-0 mb-4 md:mb-6">
              <Sparkles className="w-5 h-5 md:w-8 md:h-8 text-primary" />
            </span>
            <span className="flex-1 flex flex-col w-full min-h-0 overflow-y-auto custom-scrollbar px-2 italic">
              <span id={`${cardId}-back`} className="my-auto break-words text-sm sm:text-lg md:text-2xl font-bold leading-relaxed text-foreground whitespace-pre-wrap">
                <LatexText text={card.back} />
              </span>
            </span>
            <span className="text-xs font-black uppercase tracking-wide text-primary  mt-3 md:mt-4">
              {uiMessage(lang, "playgroundview.reverse")}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}
