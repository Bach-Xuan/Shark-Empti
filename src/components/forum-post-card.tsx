'use client';
import Link from 'next/link';
import { ReportContent } from '@/components/report-content';
import { formatForumDate } from '@/lib/date-format';
import { ForumReactionButton } from '@/components/forum-reaction-button';
import { publicAuthorName } from '@/lib/i18n/public';
import { subjectBadgeClassName } from '@/lib/subjects';
import { LatexText } from '@/components/latex-text';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from "@/components/ui/badge";
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { translations } from '@/lib/translations';
import { ForumPost } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Clock, MessageSquare, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { memo } from 'react';
import type { User } from 'firebase/auth';
import type { Language } from '@/lib/types';

type Props = {
  user: User | null;
  lang: Language;
  post: ForumPost;
  subjectLabel: string;
  liked: boolean;
  unavailable: boolean;
  onEdit: (post: ForumPost) => void;
  onDelete: (post: ForumPost) => void;
};

export const ForumPostCard = memo(function ForumPostCard({ user, lang, post, subjectLabel, liked, unavailable, onEdit, onDelete }: Props) {
  const t = translations[lang];
  return (
    <Card
      className="card-duo p-4 md:p-8 hover:translate-y-[-4px] transition-all bg-card border-border/50 group"

    >
      <div className="flex gap-3 md:gap-6">
        <Avatar className="w-9 h-9 md:w-16 md:h-16 rounded-xl md:rounded-2xl border-2 md:border-4 border-border shadow-duo group-hover:border-primary/30 transition-colors shrink-0">
          <AvatarImage src={post.authorPhoto} alt="" />
          <AvatarFallback className="bg-primary/10 text-primary font-black text-xs md:text-lg">{publicAuthorName(lang, post.authorId, post.authorName)[0]}</AvatarFallback>
        </Avatar>

        <div className="flex-1 space-y-2 md:space-y-4 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-2 min-w-0 flex-1">
              <Badge variant="outline" className={cn("w-fit font-black uppercase text-xs tracking-wide border-2 py-0.5 md:py-1", subjectBadgeClassName(post.subject))}>
                {subjectLabel}
              </Badge>
              <h2 className="text-[13px] sm:text-lg md:text-2xl font-headline font-black text-foreground uppercase tracking-tight truncate group-hover:text-primary transition-colors leading-tight">
                <Link href={`/forum/${post.id}`} className="focus-visible:outline-2 focus-visible:outline-primary"><LatexText text={post.title} /></Link>
              </h2>
            </div>

            <div
              className="flex items-center gap-1.5 md:gap-2 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-xs font-black text-muted-foreground uppercase tracking-wide flex items-center gap-0.5 md:gap-1">
                <Clock className="w-2 md:w-3 h-2 md:h-3" /> {formatForumDate(post, lang, t.edited)}
              </span>
              {user?.uid === post.authorId && (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button aria-label={lang === 'vi' ? 'Tùy chọn' : 'More options'} variant="ghost" size="icon" className="h-7 w-7 md:h-9 md:w-9 rounded-lg hover:bg-muted transition-colors">
                      <MoreVertical className="w-3.5 h-3.5 md:w-4 md:h-4 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="rounded-xl border-[3px] p-1.5 shadow-2xl">
                    <DropdownMenuItem
                      onSelect={(e) => {
                        e.preventDefault();
                        setTimeout(() => onEdit(post), 10);
                      }}
                      className="font-black uppercase text-xs gap-2 p-2.5 rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> {t.edit}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={(e) => {
                        e.preventDefault();
                        setTimeout(() => onDelete(post), 10);
                      }}
                      className="font-black uppercase text-xs gap-2 p-2.5 rounded-lg cursor-pointer text-destructive focus:text-destructive focus:bg-destructive/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> {t.delete}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>

          <p className="text-xs md:text-base font-bold text-muted-foreground line-clamp-2 leading-relaxed max-w-full">
            <LatexText text={post.content} />
          </p>

          <div className="flex items-center justify-between pt-2 md:pt-4 border-t-2 border-border/30">
            <span className="text-xs font-black text-primary uppercase tracking-wide truncate max-w-[80px] md:max-w-[150px]">{publicAuthorName(lang, post.authorId, post.authorName)}</span>
            <div className="flex items-center gap-2 md:gap-6">
              <ReportContent target={{ kind: 'post', id: post.id }} lang={lang} />
              <ForumReactionButton user={user} lang={lang} postId={post.id} count={post.likesCount}
                liked={liked} unavailable={unavailable} />
              <div className="flex items-center gap-1 md:gap-2 text-muted-foreground">
                <MessageSquare className="w-3.5 h-3.5 md:w-5 md:h-5" />
                <span className="text-xs font-black">{post.commentsCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
});
