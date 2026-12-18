'use client';

import { useOptimistic, useTransition } from 'react';
import type { User } from 'firebase/auth';
import { Heart } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { mutateForum } from '@/lib/forum-client';
import { translations } from '@/lib/translations';
import { cn } from '@/lib/utils';

type Props = {
  user: User | null | undefined;
  lang: string;
  postId: string;
  commentId?: string;
  liked: boolean;
  count: number;
  unavailable: boolean;
  large?: boolean;
};

/** Only the owner's pressed state is optimistic. The aggregate belongs to the public listener. */
export function ForumReactionButton({ user, lang, postId, commentId, liked, count, unavailable, large }: Props) {
  const { toast } = useToast();
  const t = translations[lang === 'vi' ? 'vi' : 'en'];
  const [pending, start] = useTransition();
  const [pressed, setPressed] = useOptimistic(liked);
  const label = commentId ? t.likeComment : t.likePost;
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} aria-busy={pending || unavailable}
      disabled={pending || (!!user && unavailable)}
      className={cn('inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-primary',
        pressed ? 'text-red-500' : 'text-muted-foreground hover:text-red-500')}
      onClick={event => {
        event.stopPropagation();
        if (!user) { toast({ variant: 'destructive', title: t.mustLoginToInteract }); return; }
        if (pending || unavailable) return;
        start(async () => {
          setPressed(!liked);
          try {
            await mutateForum(user, postId, { action: 'like', ...(commentId ? { commentId } : {}), liked: !liked });
          } catch {
            // Ending the transition restores the most recent confirmed value, even after a concurrent edit.
            toast({ variant: 'destructive', title: t.reactionFailed });
          }
        });
      }}>
      <Heart aria-hidden="true" className={cn(large ? 'h-5 w-5 md:h-8 md:w-8' : 'h-4 w-4 md:h-5 md:w-5', pressed && 'fill-current')} />
      <span className={cn('font-black', large ? 'text-base md:text-xl' : 'text-xs')}>{count}</span>
    </button>
  );
}
