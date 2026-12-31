'use client';
import dynamic from 'next/dynamic';
import { useProfileBio } from '@/hooks/use-profile-bio';
import { useLanguageState, useThemeState } from '@/components/app-preferences';
import { useCopyFeedback } from '@/hooks/use-copy-feedback';
import { formatStoredDate } from '@/lib/date-format';
import { showUnexpectedErrorToast } from '@/lib/error-toast';
import { uiMessage } from '@/lib/i18n';
import { readLearnerProfile, type LearnerProfile } from '@/lib/profile-schema';
import Navigation from '@/components/navigation';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PROFILE_LIMITS } from '@/lib/data-limits';
import { useAuth, useDoc, useFirestore, useUser } from '@/firebase';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { toast } from '@/hooks/use-toast';
import { translations, TranslationSet } from '@/lib/translations';
import { signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { communityRequest } from '@/lib/forum-client';
import { CalendarDays, Check, Copy, FileText, Fingerprint, Loader2, LogOut, Mail, Save, Search, Sparkles, User as UserIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { DataNotice } from '@/components/data-notice';
import { AccountDataControls } from '@/components/account-data-controls';
import { useEffect, useMemo, useRef, useState } from 'react';

const loadReport = () => import('@/components/profile-report');
const preloadReport = () => { void loadReport().catch(() => {}); };
function ReportLoading() {
  const [lang] = useLanguageState();
  return <p role="status">{lang === 'vi' ? 'Đang tải báo cáo…' : 'Loading report…'}</p>;
}
const ProfileReport = dynamic(loadReport, { ssr: false, loading: ReportLoading });

export default function ProfilePage() {
  const { user, loading: authLoading } = useUser();
  const { data: profileData, loading: profileLoading, error: profileError, retry: retryProfile } = useDoc(user ? `users/${user.uid}` : null);
  const profile = useMemo(() => readLearnerProfile(profileData), [profileData]);
  const auth = useAuth();
  const firestore = useFirestore();
  const router = useRouter();

  const [lang, setLang] = useLanguageState();
  const [theme, setTheme] = useThemeState();
  const biography = useProfileBio(user?.uid, profile?.bio ?? '');
  const { bio, isSaving } = biography;
  const { activeCopiedId, copy } = useCopyFeedback();
  const [reportRequest, setReportRequest] = useState<{ uid: string; count: number } | null>(null);
  const t: TranslationSet = translations[lang];
  // Search States
  const [searchUid, setSearchUid] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<LearnerProfile | null>(null);
  const searching = useRef(false);
  const reportTrigger = useRef<HTMLButtonElement>(null);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);

  useEffect(() => {
if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router, setLang, setTheme]);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      router.push('/login');
    } catch {
      showUnexpectedErrorToast('APP-AUTH-SIGNOUT-FAILED', 'Sign out failed.', {}, lang);
    }
  };

  const handleSaveBio = async () => {
    if (!user) return;
    await biography.save(async value => {
      await communityRequest(user, '/api/account/profile', { action: 'bio', bio: value });
    }, () => {
      toast({
        title: uiMessage(lang, "profile.updated"),
        description: uiMessage(lang, "profile.your_profile_has_been_saved_successfully"),
      });
    }, error => {
      const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code : 'APP-REQUEST-FAILED';
      showUnexpectedErrorToast(code, 'Profile update failed.', {}, lang);
    });
  };

  const handleSearchUser = async () => {
    if (searching.current) return;
    const targetUid = searchUid.trim();
    if (!targetUid) {
      toast({
        variant: "destructive",
        title: uiMessage(lang, "profile.uid_missing"),
        description: uiMessage(lang, "profile.please_enter_a_uid_to_search"),
      });
      return;
    }

    searching.current = true;
    setSearchResult(null);
    setIsSearching(true);
    try {
      const userDocRef = doc(firestore, 'users', targetUid);
      const userDoc = await getDoc(userDocRef);
      if (userDoc.exists()) {
        setSearchResult(readLearnerProfile(userDoc.data()));
        setIsSearchModalOpen(true);
      } else {
        toast({
          variant: "destructive",
          title: uiMessage(lang, "profile.not_found"),
          description: uiMessage(lang, "profile.no_user_found_with_this_uid"),
        });
      }
    } catch (error) {
      errorEmitter.emit('permission-error', new FirestorePermissionError({
        path: `users/${targetUid}`, operation: 'get',
      }, error));
    } finally {
      searching.current = false;
      setIsSearching(false);
    }
  };

  const copyToClipboard = async () => {
    if (user?.uid) {
      const outcome = await copy('uid', user.uid);
      if (outcome === 'stale') return;
      if (outcome === 'failed') {
        toast({ variant: 'destructive', title: uiMessage(lang, 'quicknotes.could_not_copy_please_try_again') });
        return;
      }
      toast({
        title: uiMessage(lang, "profile.copied"),
        description: uiMessage(lang, "profile.uid_has_been_saved_to_clipboard"),
      });
    }
  };

  const onThemeChange = (isDark: boolean) => {
    const newTheme = isDark ? 'dark' : 'light';
    setTheme(newTheme);


  };

  const creationDate = user?.metadata.creationTime
    ? new Date(user.metadata.creationTime).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })
    : '---';

  const searchMemberSince = searchResult?.createdAt != null
    ? formatStoredDate(searchResult.createdAt, lang, { day: 'numeric', month: 'long', year: 'numeric' }) : '---';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return null;
  if (profileError || !profile) return <main className="min-h-screen grid place-content-center p-4"><DataNotice lang={lang} error={profileError} invalid={!profile && !!profileData} onRetry={retryProfile} /></main>;

  return (
    <div className="min-h-screen flex flex-col bg-background transition-colors duration-500">
      <Navigation
        view="profile"
        setView={(v) => {
          if (v === 'setup') router.push('/');
          else if (v === 'dashboard') router.push('/?view=dashboard');
          else if (v === 'playground') router.push('/?view=playground');
        }}
        lang={lang}
        changeLang={(l) => {
          setLang(l);

        }}
        theme={theme}
        onThemeChange={(isDark) => onThemeChange(isDark)}
        t={t}
      />

      <main className="flex-1 main-container pt-24 md:pt-36 space-y-8 pb-20">
        <AccountDataControls lang={lang} />
        <div className="text-center mb-8">
          <h1 className="text-4xl md:text-6xl font-headline font-black text-primary uppercase tracking-tighter">
            {uiMessage(lang, "profile.academic_profile")}
          </h1>
        </div>

        <Card className="card-duo overflow-hidden bg-card hover:translate-y-[-8px]">
          <div className="bg-primary/5 p-8 md:p-12 border-b-[4px] border-border flex flex-col items-center gap-6">
            <div className="relative">
              <Avatar role="img" aria-label={uiMessage(lang, "profile.avatar")} className="w-32 h-32 md:w-40 md:h-40 border-[6px] border-background shadow-duo rounded-[3rem] transition-transform">
                <AvatarImage src={user.photoURL || ''} alt="" />
                <AvatarFallback className="bg-primary/10 text-primary text-4xl font-black">
                  {user.email?.[0].toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </div>

            <div className="text-center space-y-4">
              <h2 className="text-3xl md:text-4xl font-headline font-black text-foreground uppercase tracking-tight">
                {user.displayName}
              </h2>
              <div className="flex flex-col items-center gap-3">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <div className="flex items-center gap-2 bg-muted/50 px-4 py-1.5 rounded-full border-2 border-border/50 shadow-xs">
                    <Mail className="w-4 h-4 text-primary" />
                    <span className="text-xs md:text-sm font-bold text-muted-foreground">{user.email}</span>
                  </div>

                  <div className="flex items-center gap-2 bg-muted/30 px-4 py-1.5 rounded-full border-2 border-border/50 shadow-xs">
                    <CalendarDays className="w-4 h-4 text-primary" />
                    <span className="text-xs md:text-sm font-bold text-muted-foreground">{t.memberSince}: {creationDate}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 bg-card px-4 py-2 rounded-2xl border-4 border-border shadow-duo group transition-all hover:border-primary/50 active:translate-y-1 active:shadow-none">
                  <Fingerprint className="w-4 h-4 text-primary opacity-70" />
                  <span className="text-xs font-black text-muted-foreground tracking-wide uppercase truncate max-w-[150px] md:max-w-none">
                    UID: {user.uid}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={copyToClipboard}
                    className="h-8 w-8 rounded-xl hover:bg-muted text-primary transition-all active:scale-90"
                    aria-label={t.copyUid} title={t.copyUid}
                  >
                    {activeCopiedId === 'uid' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <CardContent className="p-8 md:p-12 space-y-10">
            <div className="space-y-6">
              <div className="space-y-4">
                <label htmlFor="profile-bio" className="text-xs font-black uppercase text-muted-foreground flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  {uiMessage(lang, "profile.my_bio_notes")}
                </label>
                <Textarea id="profile-bio"
                  className="min-h-[120px] rounded-2xl border-4 border-border bg-muted/20 font-bold p-6 focus:ring-8 focus:ring-primary/10 focus:border-primary transition-all shadow-inner text-base"
                  placeholder={uiMessage(lang, "profile.tell_shark_guru_about_yourself")}
                  value={bio} maxLength={PROFILE_LIMITS.bio}
                  disabled={isSaving} onChange={(e) => biography.edit(e.target.value)}
                />

                <Button
                  onClick={handleSaveBio}
                  disabled={isSaving}
                  className="w-full h-14 rounded-2xl btn-duo bg-primary text-primary-foreground font-black text-sm uppercase tracking-widest flex items-center justify-center gap-3 border-4 border-primary/20"
                >
                  {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                  {uiMessage(lang, "profile.save_bio")}
                </Button>
              </div>

              <div className="pt-4 border-t-4 border-dashed border-border/50">
                <Button
                  ref={reportTrigger}
                  aria-haspopup="dialog"
                  onFocus={preloadReport}
                  onMouseEnter={preloadReport}
                  onClick={() => setReportRequest(previous => ({ uid: user.uid, count: (previous?.count ?? 0) + 1 }))}
                  className="w-full h-16 rounded-2xl btn-duo bg-card text-primary font-black text-base md:text-lg uppercase tracking-[0.2em] flex items-center justify-center gap-4 border-4 border-primary/30 hover:bg-primary/5 group"
                >
                  <FileText className="w-6 h-6 group-hover:scale-110 transition-transform" />
                  {t.exportReport}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="card-duo p-6 md:p-8 bg-card hover:translate-y-[-4px]">
          <div className="space-y-4">
            <label htmlFor="profile-search-uid" className="text-xs font-black uppercase text-muted-foreground flex items-center gap-3 tracking-wide">
              <Search className="w-5 h-5 text-primary" />
              {uiMessage(lang, "profile.search_learner_by_uid")}
            </label>
            <div className="flex flex-col md:flex-row gap-4">
              <Input id="profile-search-uid"
                placeholder={uiMessage(lang, "profile.enter_user_uid")}
                value={searchUid}
                onChange={(e) => setSearchUid(e.target.value)}
                className="h-14 rounded-2xl border-4 border-border bg-muted/20 font-bold px-6 focus:ring-8 focus:ring-primary/10 focus:border-primary transition-all shadow-inner text-base flex-1"
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.repeat && !event.nativeEvent.isComposing) void handleSearchUser();
                }}
              />
              <Button
                onClick={handleSearchUser}
                disabled={isSearching}
                className="h-14 rounded-2xl btn-duo bg-card text-foreground font-black text-xs uppercase tracking-widest px-8 border-4 border-border flex items-center gap-3 shrink-0"
              >
                {isSearching ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
                {uiMessage(lang, "profile.find")}
              </Button>
            </div>
          </div>
        </Card>

        <div className="flex justify-center pt-8">
          <Button
            variant="outline"
            onClick={handleSignOut}
            className="h-16 rounded-2xl btn-duo border-4 border-destructive/20 text-destructive font-black text-base md:text-lg uppercase tracking-wider flex items-center justify-center gap-3 px-12 hover:bg-destructive/5"
          >
            <LogOut className="w-6 h-6" />
            {uiMessage(lang, "profile.sign_out")}
          </Button>
        </div>
      </main>

      {reportRequest?.uid === user.uid && <ProfileReport key={user.uid} request={reportRequest.count}
        user={user} lang={lang} reportTrigger={reportTrigger} />}

      <Dialog open={isSearchModalOpen} onOpenChange={setIsSearchModalOpen}>
        <DialogContent className="max-w-2xl w-[95vw] rounded-[2.5rem] border-[4px] border-border shadow-2xl p-0 overflow-hidden bg-background/80 backdrop-blur-2xl animate-in zoom-in-95 duration-300">
          <DialogHeader className="sr-only">
            <DialogTitle>
              {uiMessage(lang, "profile.learner_profile")}
            </DialogTitle>
          </DialogHeader>
          <div className="relative">
            <div className="bg-primary h-32 w-full opacity-10" />
            <div className="px-8 pb-12 -mt-16 flex flex-col items-center gap-6">
              <Avatar role="img" aria-label={uiMessage(lang, "profile.avatar")} className="w-32 h-32 md:w-40 md:h-40 border-[8px] border-background shadow-2xl rounded-[3rem]">
                <AvatarImage src={searchResult?.photoURL || ''} alt="" />
                <AvatarFallback className="bg-primary/10 text-primary text-4xl font-black">
                  {searchResult?.displayName?.[0]?.toUpperCase() || <UserIcon className="w-16 h-16" />}
                </AvatarFallback>
              </Avatar>

              <div className="text-center space-y-2">
                <h3 className="text-3xl md:text-5xl font-headline font-black text-primary uppercase tracking-tight">
                  {searchResult?.displayName || uiMessage(lang, 'profile.learner')}
                </h3>
                <div className="flex flex-col items-center gap-2">
                  <p className="text-xs font-black text-muted-foreground uppercase tracking-wide">
                    {uiMessage(lang, "profile.learner")}
                  </p>
                  <div className="flex items-center gap-2 bg-muted/40 px-3 py-1 rounded-full border border-border/50">
                    <CalendarDays className="w-3 h-3 text-primary" />
                    <span className="text-xs font-bold text-muted-foreground">
                      {t.memberSince}: {searchMemberSince}
                    </span>
                  </div>
                </div>
              </div>

              <div className="w-full space-y-4">
                <div className="flex items-center gap-3 text-xs font-black uppercase text-muted-foreground tracking-wide px-2">
                  <Sparkles className="w-5 h-5 text-primary" />
                  {uiMessage(lang, "profile.learner_bio")}
                </div>
                <div className="min-h-[100px] p-8 rounded-3xl bg-muted/30 border-4 border-border font-bold text-lg italic leading-relaxed shadow-inner">
                  {searchResult?.bio || (uiMessage(lang, "profile.this_learner_has_not_shared_a_bio"))}
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
