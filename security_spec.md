# ALL ONE Security Specification

## 1. Data Invariants
1. **Identity & Privilege Escalation**: A student can never assign themselves `role: 'Owner'`, toggle `isActive`, or modify another user's profile, bookmarks, or progress. Only the bootstrapped Owner (`rmohankiran74@gmail.com` with `email_verified == true`) or an active Owner document in `users/{uid}` can administer accounts and academic records.
2. **PII Isolation**: User email addresses live strictly in `users/{uid}`. Only the profile owner (`request.auth.uid == uid`) or an active verified Owner may read `users/{uid}`. Students cannot list `users`.
3. **Strict Programme Separation**: Every branch, subject, unit, topic, study material, question paper, and important question must declare `programmeId` as either `'btech'` or `'degree'`.
4. **Official Content Integrity**: Students cannot create, update, or delete `programmes`, `branches`, `subjects`, `units`, `topics`, `studyMaterials`, `questionPapers`, or `importantQuestions`.
5. **Relational & Temporal Integrity**: Timestamps (`createdAt`, `updatedAt`, `lastLogin`) must equal `request.time`. Immutable fields (`uid`, `createdAt`, `programmeId` on subjects/branches where applicable) cannot change after creation. Subcollection writes verify parent documents exist.
6. **Size & Key Strictness**: All IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` chars. Every string field has a strict max size limit. All creates use `hasAll` + `hasOnly`, and all updates use `affectedKeys().hasOnly(...)` combined with the entity validation helper.

## 2. The "Dirty Dozen" Payloads (All MUST return PERMISSION_DENIED)
1. **Self-assigned Owner role on registration**: Student creates `/users/studentA` with `{ role: "Owner", isActive: true, ... }`.
2. **Student escalates own role on update**: Student updates `/users/studentA` with `{ role: "Owner" }`.
3. **Student reactivates deactivated account**: Inactive student updates `/users/studentA` with `{ isActive: true }`.
4. **Shadow field injection**: Student creates `/users/studentA` with extra ghost field `{ isVerified: true }`.
5. **Cross-user PII read**: Student A reads `/users/studentB`.
6. **Cross-user user listing**: Student A runs `list` on `/users`.
7. **Email spoofing without verification**: Unverified user with `email: "rmohankiran74@gmail.com"` and `email_verified: false` attempts to write `/subjects/cs101`.
8. **Student modifies official syllabus**: Active student attempts to create/update `/subjects/cs101`.
9. **Cross-user bookmark poisoning**: Student A writes `/users/studentB/bookmarks/bm1` with `userId: "studentB"`.
10. **ID poisoning attack**: User attempts to create `/users/studentA/bookmarks/<1500 char string>`.
11. **Value/Type poisoning on update**: Student updates `/users/studentA` setting `displayName: 12345` or 500-character string.
12. **Forged client timestamp**: Student creates `/users/studentA/progress/p1` with `updatedAt: new Date("2020-01-01")`.
