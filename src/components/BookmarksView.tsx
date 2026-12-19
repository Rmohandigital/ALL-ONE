import { ArrowRight, Bookmark, Trash2 } from 'lucide-react';
import type { Bookmark as BookmarkType, ProgrammeId } from '../types/academic';

interface BookmarksViewProps {
  bookmarks: BookmarkType[];
  onOpenSubject: (subjectId: string, programmeId: ProgrammeId) => void;
  onRemoveBookmark: (bookmark: BookmarkType) => void;
}

export function BookmarksView({
  bookmarks,
  onOpenSubject,
  onRemoveBookmark,
}: BookmarksViewProps) {
  const btechBookmarks = bookmarks.filter((b) => b.programmeId === 'btech');
  const degreeBookmarks = bookmarks.filter((b) => b.programmeId === 'degree');

  const renderGroup = (title: string, subtitle: string, list: BookmarkType[]) => (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
      {list.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-slate-500 dark:text-slate-400">
          No {title.toLowerCase()} bookmarked yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((bm) => (
            <article
              key={bm.bookmarkId}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {bm.subjectCode} · Semester {bm.semester}
                </p>
                <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {bm.subjectName}
                </h3>
              </div>
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onRemoveBookmark(bm)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSubject(bm.subjectId, bm.programmeId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  <span>Open</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Bookmarks
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Saved subjects synced privately to your ALL ONE account, grouped separately by programme.
        </p>
      </div>

      {bookmarks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center shadow-sm">
          <Bookmark className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No bookmarks saved yet
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Bookmark any subject from My Subjects to quickly return to its syllabus and papers.
          </p>
        </div>
      ) : (
        <>
          {renderGroup('B.Tech Subjects', 'JNTUH R25 engineering subjects', btechBookmarks)}
          {renderGroup('Degree Subjects', '3-year undergraduate degree subjects', degreeBookmarks)}
        </>
      )}
    </div>
  );
}
