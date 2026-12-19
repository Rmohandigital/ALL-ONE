import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createSyllabusRecord,
  deleteSyllabusRecord,
  logOwnerAction,
  publishExtractedSyllabus,
  updateSyllabusRecord,
  uploadSyllabusPdfToStorage,
} from '../../firebase/syllabusDb';
import { extractReadableError } from '../../firebase/errors';
import { extractSyllabusWithAI } from '../../services/syllabusApi';
import {
  computeFileSha256Hex,
  detectDuplicateSubject,
  filterBranchesByProgramme,
  formatFileSize,
  getSemesterLabel,
  getSemestersForProgramme,
  sanitizeFirestoreId,
  SYLLABUS_STATUS_LABELS,
  SYLLABUS_STATUS_ORDER,
} from '../../utils/academicLogic';
import type {
  Branch,
  ExtractedSubjectDraft,
  ProgrammeId,
  Subject,
  SyllabusProcessingStatus,
  SyllabusRecord,
  UserProfile,
} from '../../types/academic';

const DEGREE_UNIVERSITIES = [
  'Osmania University',
  'Kakatiya University',
  'Andhra University',
  'Sri Venkateswara University',
  'Telangana University',
  'Mahatma Gandhi University',
  'Custom / Other',
];

interface SyllabusManagerViewProps {
  profile: UserProfile;
  branches: Branch[];
  existingSubjects: Subject[];
  syllabuses: SyllabusRecord[];
  presetSlot?: { programmeId: ProgrammeId; branchId: string; semester: number } | null;
  onPresetConsumed?: () => void;
  onRefreshAll: () => Promise<void>;
}

export function SyllabusManagerView({
  profile,
  branches,
  existingSubjects,
  syllabuses,
  presetSlot,
  onPresetConsumed,
  onRefreshAll,
}: SyllabusManagerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Selection / metadata state
  const [selectedSyllabusId, setSelectedSyllabusId] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [fileHash, setFileHash] = useState<string>('');
  const [programmeId, setProgrammeId] = useState<ProgrammeId>('btech');
  const [university, setUniversity] = useState('JNTUH');
  const [customUniversity, setCustomUniversity] = useState('');
  const [regulation, setRegulation] = useState('R25');
  const [branchId, setBranchId] = useState('');
  const [semester, setSemester] = useState(1);
  const [title, setTitle] = useState('');

  // Workflow state
  const [status, setStatus] = useState<SyllabusProcessingStatus>('uploaded');
  const [processing, setProcessing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  // Extracted draft editable preview
  const [extractedSubjects, setExtractedSubjects] = useState<ExtractedSubjectDraft[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [activeSubjectIndex, setActiveSubjectIndex] = useState(0);
  const [activeUnitIndex, setActiveUnitIndex] = useState(0);

  const programmeBranches = useMemo(
    () => filterBranchesByProgramme(branches, programmeId),
    [branches, programmeId]
  );
  const semesters = useMemo(() => getSemestersForProgramme(programmeId), [programmeId]);
  const selectedSyllabus = syllabuses.find((s) => s.syllabusId === selectedSyllabusId) || null;
  const resolvedUniversity =
    programmeId === 'btech'
      ? 'JNTUH'
      : university === 'Custom / Other'
        ? customUniversity.trim() || 'State University'
        : university;

  // Keep branchId aligned with active programme
  useEffect(() => {
    if (selectedSyllabus) return;
    if (!programmeBranches.some((b) => b.branchId === branchId)) {
      setBranchId(programmeBranches[0]?.branchId || '');
    }
    if (programmeId === 'btech') {
      setUniversity('JNTUH');
      setRegulation('R25');
      if (semester > 8) setSemester(1);
    } else {
      if (university === 'JNTUH') setUniversity(DEGREE_UNIVERSITIES[0]);
      if (regulation === 'R25') setRegulation('CBCS');
      if (semester > 6) setSemester(1);
    }
  }, [programmeId, programmeBranches]);

  // Apply quick-jump slot from Academic Database coverage matrix
  useEffect(() => {
    if (!presetSlot) return;
    setSelectedSyllabusId('');
    setSelectedFile(null);
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setFileHash('');
    setProgrammeId(presetSlot.programmeId);
    setBranchId(presetSlot.branchId);
    setSemester(presetSlot.semester);
    setUniversity(presetSlot.programmeId === 'btech' ? 'JNTUH' : DEGREE_UNIVERSITIES[0]);
    setRegulation(presetSlot.programmeId === 'btech' ? 'R25' : 'CBCS');
    setStatus('uploaded');
    setExtractedSubjects([]);
    setWarnings([]);
    setActiveSubjectIndex(0);
    setActiveUnitIndex(0);
    setNoticeMsg(
      `Selected ${presetSlot.programmeId === 'btech' ? 'B.Tech' : 'Degree'} · Branch ${presetSlot.branchId} · ${getSemesterLabel(presetSlot.semester, presetSlot.programmeId)}. Upload an official PDF syllabus below.`
    );
    onPresetConsumed?.();
  }, [presetSlot]);

  // Clean up object URLs on unmount/change
  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const loadExistingSyllabus = (rec: SyllabusRecord) => {
    setSelectedSyllabusId(rec.syllabusId);
    setSelectedFile(null);
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(rec.pdfUrl || '');
    setFileHash(rec.contentHash || '');
    setProgrammeId(rec.programmeId);
    setBranchId(rec.branchId);
    setSemester(rec.semester);
    setRegulation(rec.regulation);
    setTitle(rec.title);
    if (rec.programmeId === 'btech') {
      setUniversity('JNTUH');
    } else if (DEGREE_UNIVERSITIES.includes(rec.university)) {
      setUniversity(rec.university);
    } else {
      setUniversity('Custom / Other');
      setCustomUniversity(rec.university);
    }
    setStatus(rec.status);
    setWarnings(rec.warnings || []);
    setErrorMsg(rec.errorMessage || '');
    setNoticeMsg('');
    setDuplicateWarning('');
    setConfirmOverwrite(false);
    try {
      const parsed = JSON.parse(rec.extractedDraftJson || '[]') as ExtractedSubjectDraft[];
      setExtractedSubjects(Array.isArray(parsed) ? parsed : []);
    } catch {
      setExtractedSubjects([]);
    }
    setActiveSubjectIndex(0);
    setActiveUnitIndex(0);
  };

  const resetForNewUpload = () => {
    setSelectedSyllabusId('');
    setSelectedFile(null);
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setFileHash('');
    setTitle('');
    setStatus('uploaded');
    setExtractedSubjects([]);
    setWarnings([]);
    setErrorMsg('');
    setNoticeMsg('');
    setDuplicateWarning('');
    setConfirmOverwrite(false);
    setActiveSubjectIndex(0);
    setActiveUnitIndex(0);
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setNoticeMsg('');
    setDuplicateWarning('');
    setConfirmOverwrite(false);

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Only PDF syllabus documents (.pdf) are accepted.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('PDF file size must be 15 MB or smaller.');
      return;
    }

    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    const localBlobUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setSelectedSyllabusId('');
    setPreviewUrl(localBlobUrl);
    setTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim());
    setStatus('uploaded');
    setExtractedSubjects([]);
    setWarnings([]);

    try {
      const hash = await computeFileSha256Hex(file);
      setFileHash(hash);
      const exactDup = syllabuses.find((s) => s.contentHash && s.contentHash === hash);
      if (exactDup) {
        setDuplicateWarning(
          `Duplicate PDF detected: this exact file matches "${exactDup.title}" (${exactDup.programmeId.toUpperCase()}, Sem ${exactDup.semester}, status: ${SYLLABUS_STATUS_LABELS[exactDup.status]}).`
        );
      } else {
        const slotDup = syllabuses.find(
          (s) =>
            s.programmeId === programmeId &&
            s.branchId === branchId &&
            s.semester === semester &&
            s.status === 'published'
        );
        if (slotDup) {
          setDuplicateWarning(
            `A published syllabus already exists for this branch and semester ("${slotDup.title}"). Publishing will require your explicit confirmation before updating.`
          );
        }
      }
    } catch {
      // Hash computation is optional safeguard
    }
  };

  const handleStartAIProcessing = async () => {
    if (!selectedFile) {
      setErrorMsg('Please select a PDF file from your device to run AI syllabus processing.');
      return;
    }
    if (!branchId) {
      setErrorMsg('Please select a valid academic branch (initialize branch structure first if empty).');
      return;
    }

    const activeBranch = programmeBranches.find((b) => b.branchId === branchId);
    const academicYear = Math.ceil(semester / 2);
    const syllabusId =
      selectedSyllabusId ||
      sanitizeFirestoreId(`syl-${programmeId}-${branchId}-s${semester}-${Date.now().toString(36)}`);

    setErrorMsg('');
    setNoticeMsg('');
    setProcessing(true);

    try {
      setStatus('queued');
      const uploadRes = await uploadSyllabusPdfToStorage(programmeId, branchId, syllabusId, selectedFile);
      const storageWarning = uploadRes.warning ? [uploadRes.warning] : [];

      if (!selectedSyllabusId) {
        await createSyllabusRecord({
          syllabusId,
          title: title.trim() || selectedFile.name,
          fileName: selectedFile.name,
          fileSizeBytes: selectedFile.size,
          contentHash: fileHash,
          programmeId,
          branchId,
          university: resolvedUniversity,
          regulation: regulation.trim() || (programmeId === 'btech' ? 'R25' : 'CBCS'),
          academicYear,
          semester,
          pdfUrl: uploadRes.pdfUrl,
          storagePath: uploadRes.storagePath,
          status: 'reading_pdf',
          uploadedBy: profile.uid,
          actorEmail: profile.email,
        });
        setSelectedSyllabusId(syllabusId);
      } else {
        await updateSyllabusRecord(syllabusId, {
          status: 'reading_pdf',
          errorMessage: '',
          pdfUrl: uploadRes.pdfUrl || selectedSyllabus?.pdfUrl || '',
          storagePath: uploadRes.storagePath || selectedSyllabus?.storagePath || '',
        });
      }

      setStatus('reading_pdf');
      // Call backend AI syllabus reader (Gemini primary -> Groq backup -> SambaNova optional)
      setStatus('extracting_subjects');
      const { contentHash, extraction } = await extractSyllabusWithAI({
        file: selectedFile,
        programmeId,
        university: resolvedUniversity,
        regulation: regulation.trim() || (programmeId === 'btech' ? 'R25' : 'CBCS'),
        branchName: activeBranch?.name || branchId,
        semester,
        academicYear,
      });

      setStatus('extracting_units');
      setStatus('extracting_topics');
      setStatus('validating');

      const markedSubjects: ExtractedSubjectDraft[] = extraction.subjects.map((subj) => {
        const dup = detectDuplicateSubject(existingSubjects, {
          programmeId,
          branchId,
          regulation: regulation.trim(),
          semester: subj.semester || semester,
          subjectCode: subj.subjectCode,
          subjectName: subj.subjectName,
        });
        return {
          ...subj,
          isDuplicate: Boolean(dup),
          reviewNote: dup
            ? `Matches existing published subject "${dup.name}" (${dup.code}). Remove or confirm update before publishing.`
            : subj.reviewNote,
        };
      });

      const unitCount = markedSubjects.reduce((acc, s) => acc + s.units.length, 0);
      const topicCount = markedSubjects.reduce(
        (acc, s) => acc + s.units.reduce((ua, u) => ua + u.topics.length, 0),
        0
      );
      const mergedWarnings = [...storageWarning, ...extraction.warnings];

      await updateSyllabusRecord(syllabusId, {
        status: 'awaiting_publication',
        aiProvider: extraction.providerUsed,
        pageCount: extraction.pageCount,
        extractedSubjectCount: markedSubjects.length,
        extractedUnitCount: unitCount,
        extractedTopicCount: topicCount,
        extractionSummary: `Extracted ${markedSubjects.length} subjects, ${unitCount} units, and ${topicCount} topics via ${extraction.providerUsed.toUpperCase()}.`,
        extractedDraftJson: JSON.stringify(markedSubjects),
        warnings: mergedWarnings,
        errorMessage: '',
      });

      setFileHash(contentHash || fileHash);
      setExtractedSubjects(markedSubjects);
      setWarnings(mergedWarnings);
      setActiveSubjectIndex(0);
      setActiveUnitIndex(0);
      setStatus('awaiting_publication');
      const speedLabel = extraction.elapsedMs ? ` in ${(extraction.elapsedMs / 1000).toFixed(1)}s` : '';
      setNoticeMsg(
        `Extraction complete${speedLabel} via ${extraction.providerUsed.toUpperCase()}: ${markedSubjects.length} subjects, ${unitCount} units, ${topicCount} topics. Review carefully below before publishing.`
      );
      await onRefreshAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI syllabus extraction failed.';
      setStatus('failed');
      setErrorMsg(msg);
      if (syllabusId) {
        await updateSyllabusRecord(syllabusId, {
          status: 'failed',
          errorMessage: msg,
        }).catch(() => {});
      }
      await onRefreshAll();
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedSyllabusId) {
      setErrorMsg('Process or select a syllabus record first before saving a draft.');
      return;
    }
    setSavingDraft(true);
    setErrorMsg('');
    try {
      const unitCount = extractedSubjects.reduce((acc, s) => acc + s.units.length, 0);
      const topicCount = extractedSubjects.reduce(
        (acc, s) => acc + s.units.reduce((ua, u) => ua + u.topics.length, 0),
        0
      );
      await updateSyllabusRecord(selectedSyllabusId, {
        title: title.trim(),
        university: resolvedUniversity,
        regulation: regulation.trim(),
        semester,
        academicYear: Math.ceil(semester / 2),
        extractedSubjectCount: extractedSubjects.length,
        extractedUnitCount: unitCount,
        extractedTopicCount: topicCount,
        extractedDraftJson: JSON.stringify(extractedSubjects),
        status: 'awaiting_publication',
      });
      await logOwnerAction({
        actorUid: profile.uid,
        actorEmail: profile.email,
        action: 'SAVE_SYLLABUS_DRAFT',
        targetType: 'syllabus',
        targetId: selectedSyllabusId,
        summary: `Saved reviewed draft for ${title.trim()} (${extractedSubjects.length} subjects).`,
      });
      setNoticeMsg('Reviewed extraction saved as draft.');
      await onRefreshAll();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to save draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedSyllabus) {
      setErrorMsg('Select or process a syllabus before publishing.');
      return;
    }
    if (extractedSubjects.length === 0) {
      setErrorMsg('There are no extracted subjects to publish. Extract or add content first.');
      return;
    }

    const hasExistingPublishedInSlot =
      syllabuses.some(
        (s) =>
          s.syllabusId !== selectedSyllabus.syllabusId &&
          s.programmeId === selectedSyllabus.programmeId &&
          s.branchId === selectedSyllabus.branchId &&
          s.semester === selectedSyllabus.semester &&
          s.status === 'published'
      ) || extractedSubjects.some((s) => s.isDuplicate);

    if (hasExistingPublishedInSlot && !confirmOverwrite) {
      setErrorMsg(
        'Existing published content detected for this branch/semester. Check the overwrite confirmation box below to publish your approved updates.'
      );
      return;
    }

    setPublishing(true);
    setErrorMsg('');
    setNoticeMsg('');
    try {
      const result = await publishExtractedSyllabus({
        syllabus: {
          ...selectedSyllabus,
          title: title.trim() || selectedSyllabus.title,
          university: resolvedUniversity,
          regulation: regulation.trim() || selectedSyllabus.regulation,
          semester,
        },
        subjects: extractedSubjects,
        overwriteExisting: hasExistingPublishedInSlot,
        actorUid: profile.uid,
        actorEmail: profile.email,
      });
      setStatus('published');
      setNoticeMsg(
        `Published to Firestore: ${result.subjectsPublished} subjects, ${result.unitsPublished} units, ${result.topicsPublished} topics, and ${result.questionsPublished} questions. Students can now access this content.`
      );
      await onRefreshAll();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to publish syllabus to Firestore.'));
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteSyllabus = async (rec: SyllabusRecord) => {
    setErrorMsg('');
    try {
      await deleteSyllabusRecord(rec, profile.uid, profile.email);
      if (selectedSyllabusId === rec.syllabusId) {
        resetForNewUpload();
      }
      setNoticeMsg(`Deleted syllabus record "${rec.title}".`);
      await onRefreshAll();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to delete syllabus record.'));
    }
  };

  const updateSubjectField = <K extends keyof ExtractedSubjectDraft>(
    idx: number,
    field: K,
    value: ExtractedSubjectDraft[K]
  ) => {
    setExtractedSubjects((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s))
    );
  };

  const removeSubjectAt = (idx: number) => {
    setExtractedSubjects((prev) => prev.filter((_, i) => i !== idx));
    setActiveSubjectIndex(0);
    setActiveUnitIndex(0);
  };

  const activeSubject = extractedSubjects[activeSubjectIndex] || null;
  const safeActiveUnitIndex =
    activeSubject && activeUnitIndex < activeSubject.units.length ? activeUnitIndex : 0;
  const activeUnit = activeSubject?.units[safeActiveUnitIndex] || null;
  const activeStatusIndex = SYLLABUS_STATUS_ORDER.indexOf(status);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Upload & Manage Syllabus
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Owner-only PDF syllabus upload, live preview, Gemini/Groq AI extraction, editable review, duplicate detection, and Firestore publication.
          </p>
        </div>
        <button
          type="button"
          onClick={resetForNewUpload}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 self-start"
        >
          <Upload className="w-4 h-4 text-blue-600" />
          <span>New Syllabus Upload</span>
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {duplicateWarning && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{duplicateWarning}</span>
        </div>
      )}

      {noticeMsg && (
        <div role="status" className="flex items-start gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* Real Processing Workflow Stepper */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max">
          {SYLLABUS_STATUS_ORDER.map((step, idx) => {
            const isCurrent = status === step;
            const isDone = status !== 'failed' && activeStatusIndex > idx;
            return (
              <div key={step} className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    isCurrent
                      ? 'bg-blue-600 text-white'
                      : isDone
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {SYLLABUS_STATUS_LABELS[step]}
                </span>
                {idx < SYLLABUS_STATUS_ORDER.length - 1 && (
                  <span className="text-slate-300 dark:text-slate-700 text-xs">→</span>
                )}
              </div>
            );
          })}
          {status === 'failed' && (
            <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              Failed
            </span>
          )}
        </div>
      </section>

      {/* Main Split: Upload/Metadata + Live PDF Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Upload PDF & Curriculum Details
          </h2>

          {/* PDF Drop / Picker */}
          <div className="rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-5 text-center">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
            <FileText className="w-7 h-7 text-blue-600 mx-auto mb-2" />
            {selectedFile ? (
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{selectedFile.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {formatFileSize(selectedFile.size)} {fileHash ? `· SHA-256: ${fileHash.slice(0, 12)}...` : ''}
                </p>
              </div>
            ) : selectedSyllabus ? (
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{selectedSyllabus.fileName}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Loaded from Firestore · Status: {SYLLABUS_STATUS_LABELS[selectedSyllabus.status]}
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Select an official PDF syllabus document (max 15 MB)
              </p>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 px-4 py-2 rounded-lg border border-blue-600 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-medium"
            >
              {selectedFile ? 'Change PDF File' : 'Choose PDF Syllabus'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., JNTUH R25 B.Tech CSE Year 1 Sem I Official Syllabus"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Programme
              </label>
              <select
                value={programmeId}
                disabled={Boolean(selectedSyllabusId && !selectedFile)}
                onChange={(e) => setProgrammeId(e.target.value as ProgrammeId)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="btech">B.Tech (4 Years · Sem I–VIII)</option>
                <option value="degree">Degree (3 Years · Sem I–VI)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                University
              </label>
              {programmeId === 'btech' ? (
                <input
                  type="text"
                  value="JNTUH"
                  readOnly
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-300"
                />
              ) : (
                <select
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {DEGREE_UNIVERSITIES.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {programmeId === 'degree' && university === 'Custom / Other' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Enter University Name
                </label>
                <input
                  type="text"
                  value={customUniversity}
                  onChange={(e) => setCustomUniversity(e.target.value)}
                  placeholder="Enter Degree university name"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Regulation
              </label>
              <input
                type="text"
                value={regulation}
                onChange={(e) => setRegulation(e.target.value)}
                placeholder={programmeId === 'btech' ? 'R25' : 'CBCS'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Year & Semester
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {semesters.map((s) => (
                  <option key={s} value={s}>
                    {getSemesterLabel(s, programmeId)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Academic Branch ({programmeId === 'btech' ? 'B.Tech only' : 'Degree only'})
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {programmeBranches.length === 0 ? (
                  <option value="">No branches yet — click Initialize Branch Structure on Dashboard</option>
                ) : (
                  programmeBranches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.name} ({b.code})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={!selectedFile || processing || !branchId}
              onClick={handleStartAIProcessing}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium"
            >
              {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
              <span>{processing ? 'Processing PDF with AI...' : 'Start AI Syllabus Processing'}</span>
            </button>
            {selectedSyllabus && selectedFile && !processing && (
              <button
                type="button"
                onClick={handleStartAIProcessing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reprocess PDF</span>
              </button>
            )}
          </div>
        </section>

        {/* Live PDF Preview Panel */}
        <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            2. PDF Preview
          </h2>
          {previewUrl ? (
            <iframe
              src={previewUrl}
              title="Syllabus PDF Preview"
              className="w-full h-[460px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
            />
          ) : (
            <div className="h-[460px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center text-center p-6">
              <FileText className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Upload a PDF or select an existing uploaded syllabus below to preview it here.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Extraction Warnings */}
      {warnings.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-blue-600" />
            <span>Extraction Notices & Items Flagged for Owner Review</span>
          </h3>
          <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      {/* 3. Editable Owner Review & Publishing */}
      {extractedSubjects.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                3. Review, Edit & Publish Extracted Content ({extractedSubjects.length} subjects)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Verify every subject name, code, credit, unit title, and topic before publishing to Firestore. Duplicate items are flagged for your review.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={savingDraft}
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Save className="w-4 h-4" />
                <span>{savingDraft ? 'Saving...' : 'Save Draft'}</span>
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={handlePublish}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{publishing ? 'Publishing...' : 'Publish to Firestore'}</span>
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={confirmOverwrite}
              onChange={(e) => setConfirmOverwrite(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              Confirm overwrite if any subject/curriculum slot already exists in Firestore (required only when replacing a previously published syllabus).
            </span>
          </label>

          {/* Subject Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {extractedSubjects.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setActiveSubjectIndex(idx);
                  setActiveUnitIndex(0);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                  idx === activeSubjectIndex
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {s.subjectCode || `SUB${idx + 1}`}: {(s.subjectName || 'Untitled').slice(0, 28)}
                {(s.needsReview || s.isDuplicate) ? ' *' : ''}
              </button>
            ))}
          </div>

          {activeSubject && (
            <div className="space-y-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-5">
              {(activeSubject.needsReview || activeSubject.isDuplicate) && activeSubject.reviewNote && (
                <div className="flex items-start gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs text-slate-800 dark:text-slate-200">
                  <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{activeSubject.reviewNote}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject Name
                  </label>
                  <input
                    type="text"
                    value={activeSubject.subjectName}
                    onChange={(e) => updateSubjectField(activeSubjectIndex, 'subjectName', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject Code
                  </label>
                  <input
                    type="text"
                    value={activeSubject.subjectCode}
                    onChange={(e) => updateSubjectField(activeSubjectIndex, 'subjectCode', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Credits
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={activeSubject.credits}
                    onChange={(e) => updateSubjectField(activeSubjectIndex, 'credits', Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject Description
                  </label>
                  <textarea
                    rows={2}
                    value={activeSubject.description}
                    onChange={(e) => updateSubjectField(activeSubjectIndex, 'description', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Units & Topics ({activeSubject.units.length})
                  </h3>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const nextNum = activeSubject.units.length + 1;
                        const units = [
                          ...activeSubject.units,
                          {
                            unitNumber: nextNum,
                            unitTitle: `Unit ${nextNum}`,
                            syllabusSummary: '',
                            learningObjectives: [],
                            sourcePage: '',
                            topics: [],
                            needsReview: false,
                            reviewNote: '',
                          },
                        ];
                        updateSubjectField(activeSubjectIndex, 'units', units);
                        setActiveUnitIndex(units.length - 1);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Unit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExtractedSubjects((prev) => [
                          ...prev,
                          {
                            subjectName: 'New Subject',
                            subjectCode: `SUB${prev.length + 1}`,
                            credits: 3,
                            description: '',
                            semester,
                            units: [],
                            syllabusQuestions: [],
                            aiRevisionQuestions: [],
                            needsReview: true,
                            reviewNote: 'Manually added by Owner; please complete details before publishing.',
                          },
                        ]);
                        setActiveSubjectIndex(extractedSubjects.length);
                        setActiveUnitIndex(0);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Subject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSubjectAt(activeSubjectIndex)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Subject</span>
                    </button>
                  </div>
                </div>

                {activeSubject.units.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
                    No units yet for this subject. Click &quot;Add Unit&quot; to begin.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Left-Side Unit Names Navigation */}
                    <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-1.5" aria-label="Extracted units">
                      <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Unit Names ({activeSubject.units.length})
                      </p>
                      {activeSubject.units.map((u, idx) => {
                        const selected = idx === safeActiveUnitIndex;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setActiveUnitIndex(idx)}
                            className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                              selected
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:border-blue-300 dark:hover:border-blue-700'
                            }`}
                          >
                            <p className={`text-[11px] tabular-nums ${selected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                              Unit {u.unitNumber} · {u.topics.length} topic{u.topics.length === 1 ? '' : 's'}
                            </p>
                            <p className="mt-0.5 text-xs font-semibold leading-snug break-words">
                              {u.unitTitle || `Untitled Unit ${u.unitNumber}`}
                            </p>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          const nextNum = activeSubject.units.length + 1;
                          const units = [
                            ...activeSubject.units,
                            {
                              unitNumber: nextNum,
                              unitTitle: `Unit ${nextNum}`,
                              syllabusSummary: '',
                              learningObjectives: [],
                              sourcePage: '',
                              topics: [],
                              needsReview: false,
                              reviewNote: '',
                            },
                          ];
                          updateSubjectField(activeSubjectIndex, 'units', units);
                          setActiveUnitIndex(units.length - 1);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-dashed border-blue-300 dark:border-blue-800 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Unit</span>
                      </button>
                    </aside>

                    {/* Active Unit Editor */}
                    <div className="lg:col-span-9 min-w-0">
                {activeUnit && (() => {
                  const unit = activeUnit;
                  const uIdx = safeActiveUnitIndex;
                  return (
                  <div
                    key={uIdx}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Unit #</label>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={unit.unitNumber}
                          onChange={(e) => {
                            const units = [...activeSubject.units];
                            units[uIdx] = { ...unit, unitNumber: Number(e.target.value) };
                            updateSubjectField(activeSubjectIndex, 'units', units);
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Unit Title</label>
                        <input
                          type="text"
                          value={unit.unitTitle}
                          onChange={(e) => {
                            const units = [...activeSubject.units];
                            units[uIdx] = { ...unit, unitTitle: e.target.value };
                            updateSubjectField(activeSubjectIndex, 'units', units);
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">PDF Page</label>
                        <input
                          type="text"
                          value={unit.sourcePage || ''}
                          placeholder="p. 12"
                          onChange={(e) => {
                            const units = [...activeSubject.units];
                            units[uIdx] = { ...unit, sourcePage: e.target.value };
                            updateSubjectField(activeSubjectIndex, 'units', units);
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const units = activeSubject.units.filter((_, i) => i !== uIdx);
                            updateSubjectField(activeSubjectIndex, 'units', units);
                            setActiveUnitIndex((prev) => Math.max(0, Math.min(prev, units.length - 1)));
                          }}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          Remove Unit
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Unit Syllabus Summary</label>
                        <textarea
                          rows={2}
                          value={unit.syllabusSummary || ''}
                          onChange={(e) => {
                            const units = [...activeSubject.units];
                            units[uIdx] = { ...unit, syllabusSummary: e.target.value };
                            updateSubjectField(activeSubjectIndex, 'units', units);
                          }}
                          className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">Learning Objectives (one per line)</label>
                        <textarea
                          rows={2}
                          value={(unit.learningObjectives || []).join('\n')}
                          onChange={(e) => {
                            const units = [...activeSubject.units];
                            units[uIdx] = {
                              ...unit,
                              learningObjectives: e.target.value
                                .split('\n')
                                .map((l) => l.trim())
                                .filter(Boolean),
                            };
                            updateSubjectField(activeSubjectIndex, 'units', units);
                          }}
                          className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5 pl-2 border-l-2 border-blue-200 dark:border-blue-900">
                      {unit.topics.map((topic, tIdx) => (
                        <div key={tIdx} className="space-y-1.5 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                            <input
                              type="text"
                              value={topic.title}
                              onChange={(e) => {
                                const units = [...activeSubject.units];
                                const topics = [...unit.topics];
                                topics[tIdx] = { ...topic, title: e.target.value };
                                units[uIdx] = { ...unit, topics };
                                updateSubjectField(activeSubjectIndex, 'units', units);
                              }}
                              placeholder="Topic title"
                              className="sm:col-span-4 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              value={topic.content}
                              onChange={(e) => {
                                const units = [...activeSubject.units];
                                const topics = [...unit.topics];
                                topics[tIdx] = { ...topic, content: e.target.value };
                                units[uIdx] = { ...unit, topics };
                                updateSubjectField(activeSubjectIndex, 'units', units);
                              }}
                              placeholder="Syllabus topic details"
                              className="sm:col-span-5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                            />
                            <label className="sm:col-span-2 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 py-1.5">
                              <input
                                type="checkbox"
                                checked={Boolean(topic.isImportant)}
                                onChange={(e) => {
                                  const units = [...activeSubject.units];
                                  const topics = [...unit.topics];
                                  topics[tIdx] = { ...topic, isImportant: e.target.checked };
                                  units[uIdx] = { ...unit, topics };
                                  updateSubjectField(activeSubjectIndex, 'units', units);
                                }}
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span>Important</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                const units = [...activeSubject.units];
                                const topics = unit.topics.filter((_, i) => i !== tIdx);
                                units[uIdx] = { ...unit, topics };
                                updateSubjectField(activeSubjectIndex, 'units', units);
                              }}
                              className="sm:col-span-1 text-xs text-slate-400 hover:text-slate-900 py-1.5"
                              aria-label="Remove topic"
                            >
                              ×
                            </button>
                          </div>
                          <input
                            type="text"
                            value={(topic.subtopics || []).join('; ')}
                            onChange={(e) => {
                              const units = [...activeSubject.units];
                              const topics = [...unit.topics];
                              topics[tIdx] = {
                                ...topic,
                                subtopics: e.target.value
                                  .split(';')
                                  .map((st) => st.trim())
                                  .filter(Boolean),
                              };
                              units[uIdx] = { ...unit, topics };
                              updateSubjectField(activeSubjectIndex, 'units', units);
                            }}
                            placeholder="Subtopics separated by semicolons (;)"
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const units = [...activeSubject.units];
                          units[uIdx] = {
                            ...unit,
                            topics: [
                              ...unit.topics,
                              {
                                title: '',
                                content: '',
                                subtopics: [],
                                isImportant: false,
                                needsReview: false,
                                reviewNote: '',
                              },
                            ],
                          };
                          updateSubjectField(activeSubjectIndex, 'units', units);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 pt-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Topic</span>
                      </button>
                    </div>
                  </div>
                  );
                })()}
                    </div>
                  </div>
                )}

                {/* Extracted Syllabus Questions & AI Revision Questions */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Questions Listed in Syllabus PDF ({activeSubject.syllabusQuestions?.length || 0})
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          updateSubjectField(activeSubjectIndex, 'syllabusQuestions', [
                            ...(activeSubject.syllabusQuestions || []),
                            { question: '', answerHint: '', marks: 5, difficulty: 'medium', sourceType: 'syllabus' },
                          ])
                        }
                        className="text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        + Add
                      </button>
                    </div>
                    {(activeSubject.syllabusQuestions || []).length === 0 ? (
                      <p className="text-[11px] text-slate-500">No questions explicitly listed in this syllabus PDF.</p>
                    ) : (
                      (activeSubject.syllabusQuestions || []).map((q, qIdx) => (
                        <div key={qIdx} className="flex items-start gap-2">
                          <input
                            type="text"
                            value={q.question}
                            onChange={(e) => {
                              const list = [...(activeSubject.syllabusQuestions || [])];
                              list[qIdx] = { ...q, question: e.target.value };
                              updateSubjectField(activeSubjectIndex, 'syllabusQuestions', list);
                            }}
                            placeholder="Question text from syllabus"
                            className="flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSubjectField(
                                activeSubjectIndex,
                                'syllabusQuestions',
                                (activeSubject.syllabusQuestions || []).filter((_, i) => i !== qIdx)
                              )
                            }
                            className="text-xs text-slate-400 hover:text-slate-900 py-1.5"
                          >
                            ×
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        AI-Generated Revision Questions ({activeSubject.aiRevisionQuestions?.length || 0})
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          updateSubjectField(activeSubjectIndex, 'aiRevisionQuestions', [
                            ...(activeSubject.aiRevisionQuestions || []),
                            { question: '', answerHint: '', marks: 5, difficulty: 'medium', sourceType: 'ai_generated' },
                          ])
                        }
                        className="text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        + Add
                      </button>
                    </div>
                    {(activeSubject.aiRevisionQuestions || []).length === 0 ? (
                      <p className="text-[11px] text-slate-500">No AI-generated revision questions attached.</p>
                    ) : (
                      (activeSubject.aiRevisionQuestions || []).map((q, qIdx) => (
                        <div key={qIdx} className="flex items-start gap-2">
                          <input
                            type="text"
                            value={q.question}
                            onChange={(e) => {
                              const list = [...(activeSubject.aiRevisionQuestions || [])];
                              list[qIdx] = { ...q, question: e.target.value };
                              updateSubjectField(activeSubjectIndex, 'aiRevisionQuestions', list);
                            }}
                            placeholder="AI revision question"
                            className="flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSubjectField(
                                activeSubjectIndex,
                                'aiRevisionQuestions',
                                (activeSubject.aiRevisionQuestions || []).filter((_, i) => i !== qIdx)
                              )
                            }
                            className="text-xs text-slate-400 hover:text-slate-900 py-1.5"
                          >
                            ×
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Existing Uploaded Syllabuses Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
          Uploaded Syllabus Library ({syllabuses.length})
        </h2>
        {syllabuses.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            No syllabus PDFs uploaded yet. Upload your first official syllabus PDF above.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Document</th>
                  <th className="py-2.5 pr-4 font-medium">Programme / Reg</th>
                  <th className="py-2.5 pr-4 font-medium">Sem</th>
                  <th className="py-2.5 pr-4 font-medium">Extracted</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {syllabuses.map((rec) => (
                  <tr key={rec.syllabusId}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{rec.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{rec.fileName}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400">
                      {rec.programmeId === 'btech' ? 'B.Tech' : 'Degree'} · {rec.regulation}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      Sem {rec.semester}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {rec.extractedSubjectCount}S / {rec.extractedUnitCount}U / {rec.extractedTopicCount}T
                    </td>
                    <td className="py-3 pr-4 text-xs font-medium text-blue-600 dark:text-blue-400">
                      {SYLLABUS_STATUS_LABELS[rec.status] || rec.status}
                    </td>
                    <td className="py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => loadExistingSyllabus(rec)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-600"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${rec.title}`}
                        onClick={() => handleDeleteSyllabus(rec)}
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
