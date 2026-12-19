import { useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Search, Users } from 'lucide-react';
import { updateUserByOwner } from '../../firebase/database';
import { logOwnerAction } from '../../firebase/syllabusDb';
import { extractReadableError } from '../../firebase/errors';
import { isOwnerRole } from '../../utils/academicLogic';
import type { AuditLog, UserProfile } from '../../types/academic';

interface StudentManagementViewProps {
  profile: UserProfile;
  users: UserProfile[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
}

export function StudentManagementView({
  profile,
  users,
  auditLogs,
  onRefresh,
}: StudentManagementViewProps) {
  const [search, setSearch] = useState('');
  const [updatingUid, setUpdatingUid] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const toggleActive = async (target: UserProfile) => {
    if (target.uid === profile.uid) {
      setErrorMsg('You cannot deactivate your own active Owner account.');
      return;
    }
    setUpdatingUid(target.uid);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const nextActive = !target.isActive;
      await updateUserByOwner(target.uid, { isActive: nextActive });
      await logOwnerAction({
        actorUid: profile.uid,
        actorEmail: profile.email,
        action: nextActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
        targetType: 'user',
        targetId: target.uid,
        summary: `${nextActive ? 'Activated' : 'Deactivated'} account ${target.email}.`,
      });
      setStatusMsg(`${target.email} is now ${nextActive ? 'active' : 'deactivated'}.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to update user account status.'));
    } finally {
      setUpdatingUid('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Student Management & Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage registered student access, review account activity, and inspect the immutable Owner action log. Students cannot modify roles or access Owner controls.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-sm">
          <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {statusMsg && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-sm">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            <span>Registered Accounts ({users.length})</span>
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Name</th>
                <th className="py-2.5 pr-4 font-medium">Email</th>
                <th className="py-2.5 pr-4 font-medium">Role</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((user) => (
                <tr key={user.uid}>
                  <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                    {user.displayName}
                  </td>
                  <td className="py-3 pr-4 text-slate-600 dark:text-slate-400">{user.email}</td>
                  <td className="py-3 pr-4">
                    <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {isOwnerRole(user.role) ? 'Owner' : 'Student'}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700 dark:text-slate-300">
                    {user.isActive ? 'Active' : 'Deactivated'}
                  </td>
                  <td className="py-3 text-right">
                    {user.uid === profile.uid ? (
                      <span className="text-xs text-slate-400">Current Owner</span>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingUid === user.uid}
                        onClick={() => toggleActive(user)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-600"
                      >
                        {updatingUid === user.uid
                          ? 'Updating...'
                          : user.isActive
                            ? 'Deactivate'
                            : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-4">
          <Activity className="w-4 h-4 text-blue-600" />
          <span>Immutable Owner Audit Log ({auditLogs.length})</span>
        </h2>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            No audit entries recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {auditLogs.map((log) => (
              <div key={log.logId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {log.action.replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{log.summary}</p>
                </div>
                <span className="text-[11px] text-slate-400 font-mono shrink-0">{log.actorEmail}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
