import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  HelpCircle,
  Plus,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  createBranch,
  createImportantQuestion,
  createOrUpdateSubject,
  createQuestionPaper,
  createStudyMaterial,
  createTopic,
  createUnit,
  deleteBranch,
  deleteImportantQuestion,
  deleteQuestionPaper,
  deleteStudyMaterial,
  deleteSubject,
  deleteTopic,
  deleteUnit,
  fetchAllUsers,
  fetchTopicsForUnit,
  fetchUnitsForSubject,
  saveProgramme,
  seedStarterCatalog,
  updateTopicImportant,
  updateUserByOwner,
  uploadAcademicFile,
} from '../firebase/database';
import { extractReadableError } from '../firebase/errors';
import { canAccessOwnerAdmin, getSemestersForProgramme } from '../utils/academicLogic';
import type {
  Branch,
  DataStatus,
  ExamType,
  ImportantQuestion,
  MaterialType,
  Programme,
  ProgrammeId,
  QuestionDifficulty,
  QuestionPaper,
  StudyMaterial,
  Subject,
  Topic,
  Unit,
  UserProfile,
} from '../types/academic';

type AdminTab = 'users' | 'programmes' | 'subjects' | 'curriculum' | 'resources' | 'questions';

interface OwnerAdminViewProps {
  profile: UserProfile;
  programmes: Programme[];
  branches: Branch[];
  subjects: Subject[];
  materials: StudyMaterial[];
  questionPapers: QuestionPaper[];
  importantQuestions: ImportantQuestion[];
  onRefreshCatalog: () => Promise<void>;
}

export function OwnerAdminView({
  profile,
  programmes,
  branches,
  subjects,
  materials,
  questionPapers,
  importantQuestions,
  onRefreshCatalog,
}: OwnerAdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('users');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Users state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Programme editor state
  const [progId, setProgId] = useState<ProgrammeId>('btech');
  const [progName, setProgName] = useState('');
  const [progUniversity, setProgUniversity] = useState('');
  const [progRegulation, setProgRegulation] = useState('');
  const [progDescription, setProgDescription] = useState('');
  const [progIsSample, setProgIsSample] = useState(true);

  // Branch form
  const [branchProg, setBranchProg] = useState<ProgrammeId>('btech');
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchDesc, setBranchDesc] = useState('');

  // Subject form
  const [editingSubjectId, setEditingSubjectId] = useState<string>('');
  const [subjProg, setSubjProg] = useState<ProgrammeId>('btech');
  const [subjBranch, setSubjBranch] = useState('');
  const [subjSem, setSubjSem] = useState(1);
  const [subjName, setSubjName] = useState('');
  const [subjCode, setSubjCode] = useState('');
  const [subjReg, setSubjReg] = useState('R25');
  const [subjCredits, setSubjCredits] = useState(3);
  const [subjDesc, setSubjDesc] = useState('');
  const [subjStatus, setSubjStatus] = useState<DataStatus>('verified');

  // Curriculum (units & topics)
  const [currSubjectId, setCurrSubjectId] = useState('');
  const [currUnits, setCurrUnits] = useState<Unit[]>([]);
  const [currTopicsByUnit, setCurrTopicsByUnit] = useState<Record<string, Topic[]>>({});
  const [unitNumber, setUnitNumber] = useState(1);
  const [unitTitle, setUnitTitle] = useState('');
  const [unitSummary, setUnitSummary] = useState('');
  const [topicUnitId, setTopicUnitId] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicContent, setTopicContent] = useState('');
  const [topicImportant, setTopicImportant] = useState(false);

  // Resources (study materials & question papers)
  const [resKind, setResKind] = useState<'material' | 'paper'>('material');
  const [resSubjectId, setResSubjectId] = useState('');
  const [resTitle, setResTitle] = useState('');
  const [resDesc, setResDesc] = useState('');
  const [resMatType, setResMatType] = useState<MaterialType>('pdf');
  const [resExamYear, setResExamYear] = useState('2025');
  const [resExamType, setResExamType] = useState<ExamType>('regular');
  const [resUrl, setResUrl] = useState('');
  const [resFile, setResFile] = useState<File | null>(null);

  // Important Questions form
  const [iqSubjectId, setIqSubjectId] = useState('');
  const [iqQuestion, setIqQuestion] = useState('');
  const [iqHint, setIqHint] = useState('');
  const [iqMarks, setIqMarks] = useState(10);
  const [iqDifficulty, setIqDifficulty] = useState<QuestionDifficulty>('medium');

  const isAuthorized = canAccessOwnerAdmin(profile.role, profile.isActive);

  useEffect(() => {
    if (!isAuthorized) return;
    const loadUsers = async () => {
      setUsersLoading(true);
      try {
        const list = await fetchAllUsers();
        setUsers(list);
      } catch (err) {
        setErrorMsg(extractReadableError(err, 'Failed to load registered users.'));
      } finally {
        setUsersLoading(false);
      }
    };
    loadUsers();
  }, [isAuthorized]);

  useEffect(() => {
    const existing = programmes.find((p) => p.programmeId === progId);
    if (existing) {
      setProgName(existing.name);
      setProgUniversity(existing.university);
      setProgRegulation(existing.regulation);
      setProgDescription(existing.description);
      setProgIsSample(existing.isSampleData);
    } else if (progId === 'btech') {
      setProgName('B.Tech');
      setProgUniversity('Jawaharlal Nehru Technological University Hyderabad (JNTUH)');
      setProgRegulation('R25');
      setProgDescription('Four-year B.Tech programme across Semesters I to VIII.');
      setProgIsSample(true);
    } else {
      setProgName('Degree');
      setProgUniversity('State Undergraduate Degree Framework');
      setProgRegulation('UG CBCS');
      setProgDescription('Three-year undergraduate Degree programme across Semesters I to VI.');
      setProgIsSample(true);
    }
  }, [progId, programmes]);

  useEffect(() => {
    const matchingBranches = branches.filter((b) => b.programmeId === subjProg);
    if (!matchingBranches.some((b) => b.branchId === subjBranch)) {
      setSubjBranch(matchingBranches[0]?.branchId || '');
    }
    setSubjReg(subjProg === 'btech' ? 'R25' : 'UG CBCS');
  }, [subjProg, branches, subjBranch]);

  useEffect(() => {
    if (!currSubjectId) {
      setCurrUnits([]);
      setCurrTopicsByUnit({});
      return;
    }
    const subj = subjects.find((s) => s.subjectId === currSubjectId);
    if (!subj) return;
    const loadUnitsAndTopics = async () => {
      try {
        const unitList = await fetchUnitsForSubject(subj.subjectId, subj.programmeId);
        setCurrUnits(unitList);
        if (unitList.length > 0 && !unitList.some((u) => u.unitId === topicUnitId)) {
          setTopicUnitId(unitList[0].unitId);
        }
        const topicMap: Record<string, Topic[]> = {};
        for (const u of unitList) {
          topicMap[u.unitId] = await fetchTopicsForUnit(subj.subjectId, u.unitId, subj.programmeId);
        }
        setCurrTopicsByUnit(topicMap);
      } catch (err) {
        setErrorMsg(extractReadableError(err, 'Failed to load units for selected subject.'));
      }
    };
    loadUnitsAndTopics();
  }, [currSubjectId, subjects]);

  if (!isAuthorized) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Access Restricted
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Owner Administration is strictly reserved for authorized Owner accounts.
        </p>
      </div>
    );
  }

  const clearFeedback = () => {
    setStatusMsg('');
    setErrorMsg('');
  };

  const handleSeedStarterData = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const count = await seedStarterCatalog(profile.uid);
      await onRefreshCatalog();
      setStatusMsg(`Starter catalog loaded (${count} records written across B.Tech and Degree). All starter subjects are clearly marked as sample data.`);
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to seed starter catalog.'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (target: UserProfile) => {
    clearFeedback();
    setBusy(true);
    try {
      const nextActive = !target.isActive;
      await updateUserByOwner(target.uid, { isActive: nextActive });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isActive: nextActive } : u))
      );
      setStatusMsg(`${target.displayName} is now ${nextActive ? 'active' : 'deactivated'}.`);
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to update account status.'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRole = async (target: UserProfile) => {
    if (target.uid === profile.uid) {
      setErrorMsg('You cannot remove Owner access from your own active session.');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      const nextRole = target.role === 'Owner' ? 'Student' : 'Owner';
      await updateUserByOwner(target.uid, { role: nextRole });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
      setStatusMsg(`${target.displayName} role updated to ${nextRole}.`);
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to update user role.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProgramme = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      const exists = programmes.some((p) => p.programmeId === progId);
      await saveProgramme(
        {
          programmeId: progId,
          name: progName,
          code: progId === 'btech' ? 'BTECH' : 'DEGREE',
          university: progUniversity,
          regulation: progRegulation,
          durationYears: progId === 'btech' ? 4 : 3,
          totalSemesters: progId === 'btech' ? 8 : 6,
          description: progDescription,
          isSampleData: progIsSample,
        },
        !exists
      );
      await onRefreshCatalog();
      setStatusMsg(`${progId === 'btech' ? 'B.Tech' : 'Degree'} programme saved.`);
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to save programme.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBranch = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchName.trim() || !branchCode.trim()) {
      setErrorMsg('Branch name and code are required.');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      await createBranch({
        programmeId: branchProg,
        name: branchName,
        code: branchCode,
        durationYears: branchProg === 'btech' ? 4 : 3,
        totalSemesters: branchProg === 'btech' ? 8 : 6,
        description: branchDesc || `${branchName} stream under ${branchProg === 'btech' ? 'B.Tech' : 'Degree'}.`,
      });
      setBranchName('');
      setBranchCode('');
      setBranchDesc('');
      await onRefreshCatalog();
      setStatusMsg('Branch created.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to create branch. Ensure the parent programme exists first.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBranch = async (branchId: string) => {
    clearFeedback();
    setBusy(true);
    try {
      await deleteBranch(branchId);
      await onRefreshCatalog();
      setStatusMsg('Branch deleted.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to delete branch.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!subjBranch || !subjName.trim() || !subjCode.trim()) {
      setErrorMsg('Branch, subject name, and subject code are required.');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      await createOrUpdateSubject(
        {
          subjectId: editingSubjectId || undefined,
          programmeId: subjProg,
          branchId: subjBranch,
          semester: subjSem,
          name: subjName,
          code: subjCode,
          regulation: subjReg,
          credits: subjCredits,
          description: subjDesc || 'Academic subject outline managed in ALL ONE.',
          dataStatus: subjStatus,
        },
        Boolean(editingSubjectId)
      );
      setEditingSubjectId('');
      setSubjName('');
      setSubjCode('');
      setSubjDesc('');
      await onRefreshCatalog();
      setStatusMsg(editingSubjectId ? 'Subject updated.' : 'Subject created.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to save subject.'));
    } finally {
      setBusy(false);
    }
  };

  const handleEditSubject = (subject: Subject) => {
    setEditingSubjectId(subject.subjectId);
    setSubjProg(subject.programmeId);
    setSubjBranch(subject.branchId);
    setSubjSem(subject.semester);
    setSubjName(subject.name);
    setSubjCode(subject.code);
    setSubjReg(subject.regulation);
    setSubjCredits(subject.credits);
    setSubjDesc(subject.description);
    setSubjStatus(subject.dataStatus);
  };

  const handleDeleteSubject = async (subjectId: string) => {
    clearFeedback();
    setBusy(true);
    try {
      await deleteSubject(subjectId);
      await onRefreshCatalog();
      setStatusMsg('Subject deleted.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to delete subject.'));
    } finally {
      setBusy(false);
    }
  };

  const reloadCurriculumSubject = async (subj: Subject) => {
    const unitList = await fetchUnitsForSubject(subj.subjectId, subj.programmeId);
    setCurrUnits(unitList);
    const topicMap: Record<string, Topic[]> = {};
    for (const u of unitList) {
      topicMap[u.unitId] = await fetchTopicsForUnit(subj.subjectId, u.unitId, subj.programmeId);
    }
    setCurrTopicsByUnit(topicMap);
  };

  const handleCreateUnit = async (e: FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.subjectId === currSubjectId);
    if (!subj || !unitTitle.trim()) {
      setErrorMsg('Select a subject and enter a unit title.');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      const newUnitId = await createUnit({
        subjectId: subj.subjectId,
        programmeId: subj.programmeId,
        unitNumber,
        title: unitTitle,
        syllabusSummary: unitSummary,
      });
      setUnitTitle('');
      setUnitSummary('');
      setUnitNumber((n) => Math.min(12, n + 1));
      setTopicUnitId(newUnitId);
      await reloadCurriculumSubject(subj);
      await onRefreshCatalog();
      setStatusMsg('Unit added.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to add unit.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTopic = async (e: FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.subjectId === currSubjectId);
    if (!subj || !topicUnitId || !topicTitle.trim()) {
      setErrorMsg('Select a subject, unit, and enter a topic title.');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      const existingTopics = currTopicsByUnit[topicUnitId] || [];
      await createTopic({
        subjectId: subj.subjectId,
        unitId: topicUnitId,
        programmeId: subj.programmeId,
        title: topicTitle,
        content: topicContent,
        isImportant: topicImportant,
        orderIndex: existingTopics.length + 1,
      });
      setTopicTitle('');
      setTopicContent('');
      setTopicImportant(false);
      await reloadCurriculumSubject(subj);
      await onRefreshCatalog();
      setStatusMsg('Topic added.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to add topic.'));
    } finally {
      setBusy(false);
    }
  };

  const handleUploadResource = async (e: FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.subjectId === resSubjectId);
    if (!subj || !resTitle.trim()) {
      setErrorMsg('Select a subject and enter a title.');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      let finalUrl = resUrl.trim();
      let storagePath = '';
      if (resFile) {
        const uploaded = await uploadAcademicFile(subj.programmeId, subj.subjectId, resFile);
        finalUrl = uploaded.url;
        storagePath = uploaded.storagePath;
      }

      if (resKind === 'material') {
        await createStudyMaterial({
          programmeId: subj.programmeId,
          branchId: subj.branchId,
          subjectId: subj.subjectId,
          title: resTitle,
          description: resDesc || 'Uploaded academic resource.',
          materialType: resMatType,
          url: finalUrl,
          storagePath,
          uploadedBy: profile.uid,
        });
        setStatusMsg('Study material saved.');
      } else {
        await createQuestionPaper({
          programmeId: subj.programmeId,
          branchId: subj.branchId,
          subjectId: subj.subjectId,
          title: resTitle,
          examYear: resExamYear,
          examType: resExamType,
          url: finalUrl,
          storagePath,
          uploadedBy: profile.uid,
        });
        setStatusMsg('Question paper saved.');
      }
      setResTitle('');
      setResDesc('');
      setResUrl('');
      setResFile(null);
      await onRefreshCatalog();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to save resource.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const subj = subjects.find((s) => s.subjectId === iqSubjectId);
    if (!subj || iqQuestion.trim().length < 5) {
      setErrorMsg('Select a subject and enter a question (at least 5 characters).');
      return;
    }
    clearFeedback();
    setBusy(true);
    try {
      await createImportantQuestion({
        programmeId: subj.programmeId,
        branchId: subj.branchId,
        subjectId: subj.subjectId,
        question: iqQuestion,
        answerHint: iqHint,
        marks: iqMarks,
        difficulty: iqDifficulty,
        createdBy: profile.uid,
      });
      setIqQuestion('');
      setIqHint('');
      await onRefreshCatalog();
      setStatusMsg('Important question added.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to add important question.'));
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: AdminTab; label: string; icon: typeof Users }[] = [
    { id: 'users', label: 'Students & Users', icon: Users },
    { id: 'programmes', label: 'Programmes & Branches', icon: Database },
    { id: 'subjects', label: 'Subjects', icon: FileText },
    { id: 'curriculum', label: 'Units & Topics', icon: Plus },
    { id: 'resources', label: 'Materials & Papers', icon: Upload },
    { id: 'questions', label: 'Important Questions', icon: HelpCircle },
  ];

  const inputClass =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Owner Only</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Owner Administration
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage registered accounts, separate B.Tech and Degree curricula, uploaded files, and question banks.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSeedStarterData}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 self-start"
        >
          <Database className="w-4 h-4" />
          <span>{busy ? 'Working...' : 'Load Starter Sample Catalog'}</span>
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div role="status" className="flex items-start gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                clearFeedback();
                setTab(item.id);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab: Users */}
      {tab === 'users' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Registered Users ({users.length})
            </h2>
          </div>
          {usersLoading ? (
            <p className="p-6 text-sm text-slate-500">Loading users...</p>
          ) : users.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No user profiles found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-medium">Name</th>
                    <th className="py-3 px-4 font-medium">Email</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {u.displayName}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {u.email}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {u.role}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {u.isActive ? 'Active' : 'Deactivated'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          disabled={busy || u.uid === profile.uid}
                          onClick={() => handleToggleRole(u)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Make {u.role === 'Owner' ? 'Student' : 'Owner'}
                        </button>
                        <button
                          type="button"
                          disabled={busy || u.uid === profile.uid}
                          onClick={() => handleToggleActive(u)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white text-xs font-medium"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab: Programmes & Branches */}
      {tab === 'programmes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSaveProgramme} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Manage Programme
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Programme</label>
              <select value={progId} onChange={(e) => setProgId(e.target.value as ProgrammeId)} className={inputClass}>
                <option value="btech">B.Tech (4 Years · Sem I–VIII)</option>
                <option value="degree">Degree (3 Years · Sem I–VI)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Display Name</label>
              <input value={progName} onChange={(e) => setProgName(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">University / Board</label>
              <input value={progUniversity} onChange={(e) => setProgUniversity(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Regulation</label>
              <input value={progRegulation} onChange={(e) => setProgRegulation(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
              <textarea rows={3} value={progDescription} onChange={(e) => setProgDescription(e.target.value)} className={inputClass} />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={progIsSample} onChange={(e) => setProgIsSample(e.target.checked)} />
              Mark programme data as sample outline
            </label>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
              Save Programme
            </button>
          </form>

          <div className="space-y-6">
            <form onSubmit={handleCreateBranch} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Add Branch</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Programme</label>
                  <select value={branchProg} onChange={(e) => setBranchProg(e.target.value as ProgrammeId)} className={inputClass}>
                    <option value="btech">B.Tech</option>
                    <option value="degree">Degree</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Branch Code</label>
                  <input value={branchCode} onChange={(e) => setBranchCode(e.target.value)} placeholder="e.g. CSE or BCOM" className={inputClass} required />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Branch Name</label>
                <input value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="e.g. Computer Science and Engineering" className={inputClass} required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
                <input value={branchDesc} onChange={(e) => setBranchDesc(e.target.value)} placeholder="Short branch summary" className={inputClass} />
              </div>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
                Add Branch
              </button>
            </form>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm max-h-80 overflow-y-auto">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Existing Branches ({branches.length})
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {branches.map((b) => (
                  <li key={b.branchId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{b.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {b.programmeId === 'btech' ? 'B.Tech' : 'Degree'} · {b.code}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBranch(b.branchId)}
                      aria-label={`Delete branch ${b.name}`}
                      className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Subjects */}
      {tab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveSubject} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingSubjectId ? 'Edit Subject' : 'Add Subject'}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Programme</label>
                <select
                  value={subjProg}
                  disabled={Boolean(editingSubjectId)}
                  onChange={(e) => setSubjProg(e.target.value as ProgrammeId)}
                  className={inputClass}
                >
                  <option value="btech">B.Tech</option>
                  <option value="degree">Degree</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Semester</label>
                <select value={subjSem} onChange={(e) => setSubjSem(Number(e.target.value))} className={inputClass}>
                  {getSemestersForProgramme(subjProg).map((s) => (
                    <option key={s} value={s}>Semester {s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Branch</label>
              <select
                value={subjBranch}
                disabled={Boolean(editingSubjectId)}
                onChange={(e) => setSubjBranch(e.target.value)}
                className={inputClass}
                required
              >
                <option value="">Select branch</option>
                {branches
                  .filter((b) => b.programmeId === subjProg)
                  .map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.name} ({b.code})
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject Code</label>
                <input value={subjCode} onChange={(e) => setSubjCode(e.target.value)} placeholder="e.g. R25CS301PC" className={inputClass} required />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Regulation</label>
                <input value={subjReg} onChange={(e) => setSubjReg(e.target.value)} className={inputClass} required />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject Name</label>
              <input value={subjName} onChange={(e) => setSubjName(e.target.value)} className={inputClass} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Credits</label>
                <input type="number" min={0} max={20} value={subjCredits} onChange={(e) => setSubjCredits(Number(e.target.value))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Syllabus Status</label>
                <select value={subjStatus} onChange={(e) => setSubjStatus(e.target.value as DataStatus)} className={inputClass}>
                  <option value="verified">Verified</option>
                  <option value="sample">Sample outline</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
              <textarea rows={3} value={subjDesc} onChange={(e) => setSubjDesc(e.target.value)} className={inputClass} />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
                {editingSubjectId ? 'Update Subject' : 'Create Subject'}
              </button>
              {editingSubjectId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSubjectId('');
                    setSubjName('');
                    setSubjCode('');
                    setSubjDesc('');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm max-h-[600px] overflow-y-auto">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
              All Subjects ({subjects.length})
            </h2>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {subjects.map((s) => (
                <li key={s.subjectId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{s.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {s.programmeId === 'btech' ? 'B.Tech' : 'Degree'} · {s.code} · {s.semesterLabel} · {s.dataStatus}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEditSubject(s)}
                      className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(s.subjectId)}
                      aria-label={`Delete subject ${s.name}`}
                      className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Tab: Units & Topics */}
      {tab === 'curriculum' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Select Subject to Manage Units & Topics
            </label>
            <select value={currSubjectId} onChange={(e) => setCurrSubjectId(e.target.value)} className={`${inputClass} max-w-lg`}>
              <option value="">Choose a subject...</option>
              {subjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  [{s.programmeId === 'btech' ? 'B.Tech' : 'Degree'}] {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          {currSubjectId && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={handleCreateUnit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Add Unit</h2>
                <div className="grid grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">No.</label>
                    <input type="number" min={1} max={12} value={unitNumber} onChange={(e) => setUnitNumber(Number(e.target.value))} className={inputClass} />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Unit Title</label>
                    <input value={unitTitle} onChange={(e) => setUnitTitle(e.target.value)} className={inputClass} required />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Syllabus Summary</label>
                  <textarea rows={2} value={unitSummary} onChange={(e) => setUnitSummary(e.target.value)} className={inputClass} />
                </div>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
                  Add Unit
                </button>
              </form>

              <form onSubmit={handleCreateTopic} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Add Topic</h2>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Target Unit</label>
                  <select value={topicUnitId} onChange={(e) => setTopicUnitId(e.target.value)} className={inputClass} required>
                    <option value="">Select unit</option>
                    {currUnits.map((u) => (
                      <option key={u.unitId} value={u.unitId}>Unit {u.unitNumber}: {u.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Topic Title</label>
                  <input value={topicTitle} onChange={(e) => setTopicTitle(e.target.value)} className={inputClass} required />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Notes / Reading Content</label>
                  <textarea rows={3} value={topicContent} onChange={(e) => setTopicContent(e.target.value)} className={inputClass} />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={topicImportant} onChange={(e) => setTopicImportant(e.target.checked)} />
                  Mark as Important Topic
                </label>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
                  Add Topic
                </button>
              </form>

              <div className="lg:col-span-2 space-y-4">
                {currUnits.map((u) => {
                  const topics = currTopicsByUnit[u.unitId] || [];
                  const subj = subjects.find((s) => s.subjectId === currSubjectId)!;
                  return (
                    <div key={u.unitId} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Unit {u.unitNumber}: {u.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{u.syllabusSummary}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteUnit(subj.subjectId, u.unitId);
                            await reloadCurriculumSubject(subj);
                            setStatusMsg('Unit deleted.');
                          }}
                          className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          aria-label={`Delete Unit ${u.unitNumber}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800 mt-2">
                        {topics.map((t) => (
                          <li key={t.topicId} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                            <span className="text-slate-800 dark:text-slate-200">{t.title}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateTopicImportant(subj.subjectId, u.unitId, t.topicId, !t.isImportant);
                                  await reloadCurriculumSubject(subj);
                                  await onRefreshCatalog();
                                }}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                                  t.isImportant
                                    ? 'bg-blue-600 text-white'
                                    : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {t.isImportant ? 'Important' : 'Mark Important'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteTopic(subj.subjectId, u.unitId, t.topicId);
                                  await reloadCurriculumSubject(subj);
                                  await onRefreshCatalog();
                                }}
                                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                aria-label={`Delete topic ${t.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Materials & Papers */}
      {tab === 'resources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleUploadResource} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upload Study Material or Question Paper
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setResKind('material')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium ${
                  resKind === 'material' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                Study Material
              </button>
              <button
                type="button"
                onClick={() => setResKind('paper')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium ${
                  resKind === 'paper' ? 'bg-blue-600 text-white' : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                Question Paper
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject</label>
              <select value={resSubjectId} onChange={(e) => setResSubjectId(e.target.value)} className={inputClass} required>
                <option value="">Select subject</option>
                {subjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    [{s.programmeId === 'btech' ? 'B.Tech' : 'Degree'}] {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Title</label>
              <input value={resTitle} onChange={(e) => setResTitle(e.target.value)} className={inputClass} required />
            </div>
            {resKind === 'material' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Type</label>
                  <select value={resMatType} onChange={(e) => setResMatType(e.target.value as MaterialType)} className={inputClass}>
                    <option value="pdf">PDF</option>
                    <option value="notes">Notes</option>
                    <option value="slides">Slides</option>
                    <option value="link">Link</option>
                    <option value="video">Video</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
                  <textarea rows={2} value={resDesc} onChange={(e) => setResDesc(e.target.value)} className={inputClass} />
                </div>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Exam Year</label>
                  <input value={resExamYear} onChange={(e) => setResExamYear(e.target.value)} className={inputClass} required />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Exam Type</label>
                  <select value={resExamType} onChange={(e) => setResExamType(e.target.value as ExamType)} className={inputClass}>
                    <option value="regular">Regular</option>
                    <option value="supplementary">Supplementary</option>
                    <option value="midterm">Midterm</option>
                    <option value="model">Model</option>
                  </select>
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Upload File (Firebase Storage, optional)
              </label>
              <input
                type="file"
                onChange={(e) => setResFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white file:text-xs file:font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Or external URL (https://...)
              </label>
              <input value={resUrl} onChange={(e) => setResUrl(e.target.value)} placeholder="https://..." className={inputClass} />
            </div>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
              {busy ? 'Uploading...' : 'Save Resource'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Study Materials ({materials.length})
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {materials.map((m) => (
                  <li key={m.materialId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{m.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{m.programmeId} · {m.subjectId} · {m.materialType}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteStudyMaterial(m);
                        await onRefreshCatalog();
                        setStatusMsg('Material removed.');
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      aria-label={`Delete material ${m.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Question Papers ({questionPapers.length})
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {questionPapers.map((p) => (
                  <li key={p.paperId} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{p.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{p.programmeId} · {p.examYear} · {p.examType}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteQuestionPaper(p);
                        await onRefreshCatalog();
                        setStatusMsg('Question paper removed.');
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      aria-label={`Delete paper ${p.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Important Questions */}
      {tab === 'questions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateQuestion} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Add Important Question</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject</label>
              <select value={iqSubjectId} onChange={(e) => setIqSubjectId(e.target.value)} className={inputClass} required>
                <option value="">Select subject</option>
                {subjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    [{s.programmeId === 'btech' ? 'B.Tech' : 'Degree'}] {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Question Text</label>
              <textarea rows={3} value={iqQuestion} onChange={(e) => setIqQuestion(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Answer Outline / Hint</label>
              <textarea rows={3} value={iqHint} onChange={(e) => setIqHint(e.target.value)} className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Marks</label>
                <input type="number" min={1} max={100} value={iqMarks} onChange={(e) => setIqMarks(Number(e.target.value))} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Difficulty</label>
                <select value={iqDifficulty} onChange={(e) => setIqDifficulty(e.target.value as QuestionDifficulty)} className={inputClass}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
              Add Question
            </button>
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm max-h-[560px] overflow-y-auto">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              All Important Questions ({importantQuestions.length})
            </h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {importantQuestions.map((iq) => (
                <li key={iq.questionId} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{iq.question}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {iq.programmeId} · {iq.marks} marks · {iq.difficulty}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteImportantQuestion(iq.questionId);
                      await onRefreshCatalog();
                      setStatusMsg('Question deleted.');
                    }}
                    className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
                    aria-label="Delete important question"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
