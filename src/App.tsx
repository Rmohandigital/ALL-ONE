import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase/config';
import { ensureUserProfile, logoutUser, updateOwnProfilePreferences } from './firebase/auth';
import {
  fetchBranchesByProgramme,
  fetchImportantQuestions,
  fetchProgrammes,
  fetchQuestionPapers,
  fetchStudyMaterials,
  fetchSubjectsByProgramme,
  fetchTopicsForUnit,
  fetchUnitsForSubject,
  fetchUserBookmarks,
  fetchUserProgress,
  setTopicCompletion,
  toggleSubjectBookmark,
} from './firebase/database';
import {
  fetchAIStudyContentForProgramme,
  fetchQuestionBankByProgramme,
} from './firebase/syllabusDb';
import { extractReadableError } from './firebase/errors';
import {
  getCatalogUnitsAndTopicsForSubject,
  getOfficialSyllabusCatalog,
  mergeCatalogWithFirestore,
} from './data/officialSyllabusCatalog';
import { makeProgressDocId } from './utils/academicLogic';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadingScreen } from './components/LoadingScreen';
import { WelcomeTitleCard } from './components/WelcomeTitleCard';
import { ThemeProvider, useTheme } from './components/ThemeProvider';
import { LoginPage } from './pages/LoginPage';
import { DeactivatedPage } from './pages/DeactivatedPage';
import { DashboardLayout, type AppNotification } from './components/DashboardLayout';
import { DashboardHome } from './components/DashboardHome';
import { SubjectsView } from './components/SubjectsView';
import { SubjectDetailView } from './components/SubjectDetailView';
import { ImportantTopicsView } from './components/ImportantTopicsView';
import { QuestionBankView } from './components/QuestionBankView';
import { BookmarksView } from './components/BookmarksView';
import { MathSolverView } from './components/MathSolverView';
import { ProgressView } from './components/ProgressView';
import { SettingsView } from './components/SettingsView';
import { OwnerPortal } from './pages/OwnerPortal';
import type {
  AIStudyContent,
  Bookmark,
  Branch,
  ImportantQuestion,
  NavSection,
  Programme,
  ProgrammeId,
  QuestionBankEntry,
  QuestionPaper,
  StudyMaterial,
  Subject,
  ThemePreference,
  Topic,
  TopicProgress,
  Unit,
  UserProfile,
} from './types/academic';

function AppShell() {
  const { setTheme } = useTheme();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [globalNotice, setGlobalNotice] = useState('');
  const [globalError, setGlobalError] = useState('');

  const maybeShowWelcome = useCallback((userProfile: UserProfile) => {
    if (!userProfile.isActive) return;
    try {
      const seen = localStorage.getItem(`allone_welcome_v1_${userProfile.uid}`);
      if (!seen) {
        setShowWelcome(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleCompleteWelcome = useCallback(() => {
    if (profile?.uid) {
      try {
        localStorage.setItem(`allone_welcome_v1_${profile.uid}`, '1');
      } catch {
        // Ignore storage errors
      }
    }
    setShowWelcome(false);
  }, [profile?.uid]);

  // Navigation & filters
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [activeProgramme, setActiveProgramme] = useState<ProgrammeId>('btech');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [selectedSemester, setSelectedSemester] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openedSubject, setOpenedSubject] = useState<Subject | null>(null);
  const [mathLaunchContext, setMathLaunchContext] = useState<{ subjectId?: string; question?: string } | null>(null);

  // Separate academic datasets
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [btechBranches, setBtechBranches] = useState<Branch[]>([]);
  const [degreeBranches, setDegreeBranches] = useState<Branch[]>([]);
  const [btechSubjects, setBtechSubjects] = useState<Subject[]>([]);
  const [degreeSubjects, setDegreeSubjects] = useState<Subject[]>([]);
  const [studyMaterials, setStudyMaterials] = useState<StudyMaterial[]>([]);
  const [questionPapers, setQuestionPapers] = useState<QuestionPaper[]>([]);
  const [importantQuestions, setImportantQuestions] = useState<ImportantQuestion[]>([]);
  const [aiStudyContents, setAiStudyContents] = useState<AIStudyContent[]>([]);
  const [questionBankEntries, setQuestionBankEntries] = useState<QuestionBankEntry[]>([]);
  const [topicsBySubject, setTopicsBySubject] = useState<Record<string, Topic[]>>({});
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Active subject detail state
  const [detailUnits, setDetailUnits] = useState<Unit[]>([]);
  const [detailTopicsByUnit, setDetailTopicsByUnit] = useState<Record<string, Topic[]>>({});
  const [detailLoading, setDetailLoading] = useState(false);

  // User-private data
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [progress, setProgress] = useState<TopicProgress[]>([]);

  // Subscribe to Firebase auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setBookmarks([]);
        setProgress([]);
        setOpenedSubject(null);
        setActiveSection('dashboard');
        setAuthReady(true);
        return;
      }

      try {
        const userProfile = await ensureUserProfile(user);
        setProfile(userProfile);
        maybeShowWelcome(userProfile);
        if (userProfile.theme) {
          setTheme(userProfile.theme);
        }
        if (userProfile.preferredProgramme === 'btech' || userProfile.preferredProgramme === 'degree') {
          setActiveProgramme(userProfile.preferredProgramme);
        }
        if (userProfile.preferredBranchId) {
          setSelectedBranchId(userProfile.preferredBranchId);
        }
      } catch (err) {
        console.error('Profile verification failed:', err);
        setGlobalError(extractReadableError(err, 'Could not load your user profile from Firestore.'));
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [setTheme, maybeShowWelcome]);

  // Load separated B.Tech and Degree catalog + private user data once authenticated & active
  const loadWorkspaceData = useCallback(async (uid: string) => {
    setCatalogLoading(true);
    setGlobalError('');
    try {
      const [
        progs,
        bBranches,
        dBranches,
        bSubjects,
        dSubjects,
        bMaterials,
        dMaterials,
        bPapers,
        dPapers,
        bQuestions,
        dQuestions,
        bAI,
        dAI,
        bQB,
        dQB,
        userBms,
        userProg,
      ] = await Promise.all([
        fetchProgrammes().catch(() => []),
        fetchBranchesByProgramme('btech').catch(() => []),
        fetchBranchesByProgramme('degree').catch(() => []),
        fetchSubjectsByProgramme('btech').catch(() => []),
        fetchSubjectsByProgramme('degree').catch(() => []),
        fetchStudyMaterials('btech').catch(() => []),
        fetchStudyMaterials('degree').catch(() => []),
        fetchQuestionPapers('btech').catch(() => []),
        fetchQuestionPapers('degree').catch(() => []),
        fetchImportantQuestions('btech').catch(() => []),
        fetchImportantQuestions('degree').catch(() => []),
        fetchAIStudyContentForProgramme('btech', true).catch(() => []),
        fetchAIStudyContentForProgramme('degree', true).catch(() => []),
        fetchQuestionBankByProgramme('btech', true).catch(() => []),
        fetchQuestionBankByProgramme('degree', true).catch(() => []),
        fetchUserBookmarks(uid).catch(() => []),
        fetchUserProgress(uid).catch(() => []),
      ]);

      const onlyPublished = (list: Subject[]) =>
        list.filter((s) => !s.publicationStatus || s.publicationStatus === 'published');
      const pubBtech = onlyPublished(bSubjects);
      const pubDegree = onlyPublished(dSubjects);

      // Build topic index only for Firestore subjects that exist; catalog covers everything else
      const fsSubjects = [...pubBtech, ...pubDegree];
      const fsTopicIndex: Record<string, Topic[]> = {};
      if (fsSubjects.length > 0 && fsSubjects.length <= 24) {
        await Promise.all(
          fsSubjects.map(async (subj) => {
            try {
              const units = await fetchUnitsForSubject(subj.subjectId, subj.programmeId);
              const nested = await Promise.all(
                units.map((u) => fetchTopicsForUnit(subj.subjectId, u.unitId, subj.programmeId))
              );
              fsTopicIndex[subj.subjectId] = nested.flat();
            } catch {
              // Keep pre-loaded catalog topics for this subject
            }
          })
        );
      }

      const merged = mergeCatalogWithFirestore(
        progs,
        [...bBranches, ...dBranches],
        fsSubjects,
        fsTopicIndex
      );

      setProgrammes(merged.programmes);
      setBtechBranches(merged.btechBranches);
      setDegreeBranches(merged.degreeBranches);
      setBtechSubjects(merged.btechSubjects);
      setDegreeSubjects(merged.degreeSubjects);
      setStudyMaterials([...bMaterials, ...dMaterials]);
      setQuestionPapers([...bPapers, ...dPapers]);
      setImportantQuestions([...bQuestions, ...dQuestions]);
      setAiStudyContents([...bAI, ...dAI]);
      setQuestionBankEntries([...bQB, ...dQB]);
      setBookmarks(userBms);
      setProgress(userProg);
      setTopicsBySubject(merged.topicsBySubject);
    } catch {
      // Fallback gracefully to the complete bundled official catalog
      const catalog = getOfficialSyllabusCatalog();
      setProgrammes(catalog.programmes);
      setBtechBranches(catalog.branches.filter((b) => b.programmeId === 'btech'));
      setDegreeBranches(catalog.branches.filter((b) => b.programmeId === 'degree'));
      setBtechSubjects(catalog.subjects.filter((s) => s.programmeId === 'btech'));
      setDegreeSubjects(catalog.subjects.filter((s) => s.programmeId === 'degree'));
      setTopicsBySubject(catalog.topicsBySubject);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !profile || !profile.isActive) return;
    loadWorkspaceData(profile.uid);
  }, [authReady, profile?.uid, profile?.isActive, loadWorkspaceData]);

  const allBranches = useMemo(
    () => [...btechBranches, ...degreeBranches],
    [btechBranches, degreeBranches]
  );
  const allSubjects = useMemo(
    () => [...btechSubjects, ...degreeSubjects],
    [btechSubjects, degreeSubjects]
  );

  const handleOpenSubject = useCallback(async (subject: Subject) => {
    setOpenedSubject(subject);
    setActiveProgramme(subject.programmeId);
    setActiveSection('subjects');
    setDetailLoading(true);
    setGlobalError('');
    try {
      const fsUnits = await fetchUnitsForSubject(subject.subjectId, subject.programmeId).catch(() => []);
      if (fsUnits.length > 0) {
        const map: Record<string, Topic[]> = {};
        const fallback = getCatalogUnitsAndTopicsForSubject(subject.subjectId);
        await Promise.all(
          fsUnits.map(async (u) => {
            const fsTopics = await fetchTopicsForUnit(subject.subjectId, u.unitId, subject.programmeId).catch(() => []);
            map[u.unitId] = fsTopics.length > 0 ? fsTopics : fallback.topicsByUnit[u.unitId] || [];
          })
        );
        setDetailUnits(fsUnits);
        setDetailTopicsByUnit(map);
        setTopicsBySubject((prev) => ({
          ...prev,
          [subject.subjectId]: Object.values(map).flat(),
        }));
      } else {
        const fallback = getCatalogUnitsAndTopicsForSubject(subject.subjectId);
        setDetailUnits(fallback.units);
        setDetailTopicsByUnit(fallback.topicsByUnit);
        setTopicsBySubject((prev) => ({
          ...prev,
          [subject.subjectId]: Object.values(fallback.topicsByUnit).flat(),
        }));
      }
    } catch {
      const fallback = getCatalogUnitsAndTopicsForSubject(subject.subjectId);
      setDetailUnits(fallback.units);
      setDetailTopicsByUnit(fallback.topicsByUnit);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleOpenSubjectById = useCallback(
    (subjectId: string, programmeId: ProgrammeId) => {
      const match = allSubjects.find(
        (s) => s.subjectId === subjectId && s.programmeId === programmeId
      );
      if (match) {
        handleOpenSubject(match);
      } else {
        setActiveProgramme(programmeId);
        setActiveSection('subjects');
      }
    },
    [allSubjects, handleOpenSubject]
  );

  const handleProgrammeChange = useCallback(
    (next: ProgrammeId, goToSubjects = false) => {
      setActiveProgramme(next);
      setSelectedBranchId('');
      setSelectedSemester('all');
      setOpenedSubject(null);
      if (goToSubjects) {
        setActiveSection('subjects');
      }
      if (profile && profile.isActive) {
        updateOwnProfilePreferences(profile.uid, {
          preferredProgramme: next,
          preferredBranchId: '',
        }).catch(() => {});
      }
    },
    [profile]
  );

  const handleBranchChange = useCallback(
    (branchId: string) => {
      setSelectedBranchId(branchId);
      if (profile && profile.isActive) {
        updateOwnProfilePreferences(profile.uid, { preferredBranchId: branchId }).catch(() => {});
      }
    },
    [profile]
  );

  const handleToggleBookmark = useCallback(
    async (subject: Subject) => {
      if (!profile) return;
      const exists = bookmarks.some((b) => b.subjectId === subject.subjectId);
      setGlobalError('');
      try {
        const nowSaved = await toggleSubjectBookmark(profile.uid, subject, exists);
        if (nowSaved) {
          setBookmarks((prev) => [
            ...prev.filter((b) => b.subjectId !== subject.subjectId),
            {
              bookmarkId: `bm_${subject.subjectId}`,
              userId: profile.uid,
              subjectId: subject.subjectId,
              subjectName: subject.name,
              subjectCode: subject.code,
              programmeId: subject.programmeId,
              branchId: subject.branchId,
              semester: subject.semester,
            },
          ]);
          setGlobalNotice(`Bookmarked ${subject.name}.`);
        } else {
          setBookmarks((prev) => prev.filter((b) => b.subjectId !== subject.subjectId));
          setGlobalNotice(`Removed bookmark for ${subject.name}.`);
        }
      } catch (err) {
        setGlobalError(extractReadableError(err, 'Failed to update bookmark.'));
      }
    },
    [profile, bookmarks]
  );

  const handleRemoveBookmark = useCallback(
    async (bm: Bookmark) => {
      const subj = allSubjects.find((s) => s.subjectId === bm.subjectId);
      if (subj) {
        await handleToggleBookmark(subj);
      } else if (profile) {
        await toggleSubjectBookmark(
          profile.uid,
          {
            subjectId: bm.subjectId,
            programmeId: bm.programmeId,
            branchId: bm.branchId,
            semester: bm.semester,
            semesterLabel: `Sem ${bm.semester}`,
            name: bm.subjectName,
            code: bm.subjectCode,
            regulation: '',
            credits: 0,
            description: '',
            dataStatus: 'sample',
          },
          true
        );
        setBookmarks((prev) => prev.filter((b) => b.bookmarkId !== bm.bookmarkId));
      }
    },
    [allSubjects, handleToggleBookmark, profile]
  );

  const handleToggleTopicComplete = useCallback(
    async (subject: Subject, unitId: string, topicId: string, nextCompleted: boolean) => {
      if (!profile) return;
      const progressId = makeProgressDocId(subject.subjectId, topicId);
      const alreadyExists = progress.some((p) => p.progressId === progressId);
      setGlobalError('');
      try {
        await setTopicCompletion(profile.uid, subject, unitId, topicId, nextCompleted, alreadyExists);
        setProgress((prev) => {
          if (alreadyExists) {
            return prev.map((p) =>
              p.progressId === progressId ? { ...p, completed: nextCompleted } : p
            );
          }
          return [
            ...prev,
            {
              progressId,
              userId: profile.uid,
              programmeId: subject.programmeId,
              branchId: subject.branchId,
              subjectId: subject.subjectId,
              unitId,
              topicId,
              completed: nextCompleted,
            },
          ];
        });
      } catch (err) {
        setGlobalError(extractReadableError(err, 'Failed to save topic progress.'));
      }
    },
    [profile, progress]
  );

  const handleLogout = useCallback(async () => {
    await logoutUser();
    setProfile(null);
    setFirebaseUser(null);
    setOpenedSubject(null);
    setGlobalNotice('');
    setGlobalError('');
  }, []);

  const notifications = useMemo<AppNotification[]>(() => {
    const list: AppNotification[] = [];
    if (firebaseUser && !firebaseUser.emailVerified) {
      list.push({
        id: 'verify-email',
        title: 'Verify your email address',
        description: 'Confirm your email address in Settings to secure your account.',
        actionLabel: 'Open Settings',
        onAction: () => setActiveSection('settings'),
      });
    }
    return list;
  }, [firebaseUser]);

  if (!authReady) {
    return <LoadingScreen message="Checking your session..." />;
  }

  if (!firebaseUser || !profile) {
    return (
      <LoginPage
        externalError={globalError}
        onAuthenticated={(authenticatedProfile, notice) => {
          setGlobalError('');
          setProfile(authenticatedProfile);
          maybeShowWelcome(authenticatedProfile);
          if (authenticatedProfile.theme) setTheme(authenticatedProfile.theme);
          if (notice) setGlobalNotice(notice);
        }}
      />
    );
  }

  if (!profile.isActive) {
    return <DeactivatedPage email={profile.email} onLogout={handleLogout} />;
  }

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    if (section !== 'subjects') {
      setOpenedSubject(null);
    }
    setGlobalNotice('');
  };

  return (
    <>
      {showWelcome && (
        <WelcomeTitleCard
          displayName={profile.displayName}
          roleLabel={profile.role === 'Student' ? 'Student Learning Workspace' : undefined}
          onComplete={handleCompleteWelcome}
        />
      )}
      <DashboardLayout
        profile={profile}
        activeSection={activeSection}
        activeProgramme={activeProgramme}
        searchQuery={searchQuery}
        allSubjects={allSubjects}
        allBranches={allBranches}
        notifications={notifications}
        onNavigate={handleNavigate}
        onSearchChange={setSearchQuery}
        onOpenSubject={(subj) => {
          setActiveProgramme(subj.programmeId);
          setActiveSection('subjects');
          handleOpenSubject(subj);
        }}
        onLogout={handleLogout}
        onReplayIntro={() => setShowWelcome(true)}
      >
      {globalNotice && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100"
        >
          <span>{globalNotice}</span>
          <button
            type="button"
            onClick={() => setGlobalNotice('')}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            Dismiss
          </button>
        </div>
      )}

      {globalError && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100"
        >
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError('')}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeSection === 'dashboard' && (
        <DashboardHome
          profile={profile}
          programmes={programmes}
          activeProgramme={activeProgramme}
          btechSubjectCount={btechSubjects.length}
          degreeSubjectCount={degreeSubjects.length}
          btechBranchCount={btechBranches.length}
          degreeBranchCount={degreeBranches.length}
          bookmarks={bookmarks}
          progress={progress}
          allSubjects={allSubjects}
          allBranches={allBranches}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectProgramme={handleProgrammeChange}
          onOpenSubject={handleOpenSubjectById}
          onOpenSubjectObj={(subj) => {
            setActiveProgramme(subj.programmeId);
            setActiveSection('subjects');
            handleOpenSubject(subj);
          }}
          onNavigate={handleNavigate}
        />
      )}

      {activeSection === 'subjects' && (
        openedSubject ? (
          <SubjectDetailView
            subject={openedSubject}
            branch={allBranches.find((b) => b.branchId === openedSubject.branchId)}
            units={detailUnits}
            topicsByUnit={detailTopicsByUnit}
            materials={studyMaterials.filter(
              (m) => m.subjectId === openedSubject.subjectId && m.programmeId === openedSubject.programmeId
            )}
            questionPapers={questionPapers.filter(
              (p) => p.subjectId === openedSubject.subjectId && p.programmeId === openedSubject.programmeId
            )}
            importantQuestions={importantQuestions.filter(
              (q) => q.subjectId === openedSubject.subjectId && q.programmeId === openedSubject.programmeId
            )}
            aiStudyContents={aiStudyContents.filter(
              (a) => a.subjectId === openedSubject.subjectId && a.programmeId === openedSubject.programmeId
            )}
            questionBankEntries={questionBankEntries.filter(
              (qb) => qb.subjectId === openedSubject.subjectId && qb.programmeId === openedSubject.programmeId
            )}
            progress={progress}
            isBookmarked={bookmarks.some((b) => b.subjectId === openedSubject.subjectId)}
            loading={detailLoading}
            onBack={() => setOpenedSubject(null)}
            onToggleBookmark={handleToggleBookmark}
            onToggleTopicComplete={handleToggleTopicComplete}
            onOpenMathAI={(subj, q) => {
              setActiveProgramme(subj.programmeId);
              setMathLaunchContext({ subjectId: subj.subjectId, question: q });
              setOpenedSubject(null);
              setActiveSection('math-ai');
            }}
          />
        ) : (
          <SubjectsView
            activeProgramme={activeProgramme}
            selectedBranchId={selectedBranchId}
            selectedSemester={selectedSemester}
            searchQuery={searchQuery}
            branches={activeProgramme === 'btech' ? btechBranches : degreeBranches}
            subjects={activeProgramme === 'btech' ? btechSubjects : degreeSubjects}
            allSubjects={allSubjects}
            allBranches={allBranches}
            bookmarks={bookmarks}
            progress={progress}
            loading={catalogLoading}
            onProgrammeChange={(next) => handleProgrammeChange(next, false)}
            onBranchChange={handleBranchChange}
            onSemesterChange={setSelectedSemester}
            onSearchChange={setSearchQuery}
            onOpenSubject={(subj) => {
              setActiveProgramme(subj.programmeId);
              handleOpenSubject(subj);
            }}
            onToggleBookmark={handleToggleBookmark}
          />
        )
      )}

      {activeSection === 'math-ai' && (
        <MathSolverView
          uid={profile.uid}
          activeProgramme={activeProgramme}
          subjects={allSubjects}
          topicsBySubject={topicsBySubject}
          initialSubjectId={mathLaunchContext?.subjectId}
          initialQuestion={mathLaunchContext?.question}
          onConsumeInitial={() => setMathLaunchContext(null)}
        />
      )}

      {activeSection === 'important-topics' && (
        <ImportantTopicsView
          activeProgramme={activeProgramme}
          searchQuery={searchQuery}
          branches={activeProgramme === 'btech' ? btechBranches : degreeBranches}
          subjects={activeProgramme === 'btech' ? btechSubjects : degreeSubjects}
          topicsBySubject={topicsBySubject}
          progress={progress}
          loading={catalogLoading}
          onProgrammeChange={(next) => handleProgrammeChange(next, false)}
          onOpenSubject={handleOpenSubject}
          onToggleTopicComplete={handleToggleTopicComplete}
        />
      )}

      {activeSection === 'question-bank' && (
        <QuestionBankView
          activeProgramme={activeProgramme}
          searchQuery={searchQuery}
          subjects={activeProgramme === 'btech' ? btechSubjects : degreeSubjects}
          importantQuestions={importantQuestions}
          questionBankEntries={questionBankEntries}
          questionPapers={questionPapers}
          onProgrammeChange={(next) => handleProgrammeChange(next, false)}
        />
      )}

      {activeSection === 'bookmarks' && (
        <BookmarksView
          bookmarks={bookmarks}
          onOpenSubject={handleOpenSubjectById}
          onRemoveBookmark={handleRemoveBookmark}
        />
      )}

      {activeSection === 'progress' && (
        <ProgressView
          subjects={allSubjects}
          topicsBySubject={topicsBySubject}
          progress={progress}
          onOpenSubject={handleOpenSubject}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsView
          profile={profile}
          emailVerified={firebaseUser.emailVerified}
          onProfileUpdated={(nextName: string, nextTheme: ThemePreference) => {
            setProfile((prev) =>
              prev ? { ...prev, displayName: nextName, theme: nextTheme } : prev
            );
          }}
          onLogout={handleLogout}
        />
      )}
      </DashboardLayout>
    </>
  );
}

function isOwnerRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '') === '/owner-admin';
}

export default function App() {
  const [ownerRoute, setOwnerRoute] = useState<boolean>(isOwnerRoute);

  useEffect(() => {
    const onPopState = () => setOwnerRoute(isOwnerRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const goToStudentPortal = useCallback(() => {
    window.history.pushState({}, '', '/');
    setOwnerRoute(false);
  }, []);

  return (
    <ErrorBoundary>
      <ThemeProvider>
        {ownerRoute ? (
          <OwnerPortal onGoToStudentPortal={goToStudentPortal} />
        ) : (
          <AppShell />
        )}
      </ThemeProvider>
    </ErrorBoundary>
  );
}
