import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, OWNER_EMAIL } from './config';
import { handleFirestoreError, OperationType } from './errors';
import type { ProgrammeId, ThemePreference, UserProfile, UserRole } from '../types/academic';
import { clampString, FIELD_LIMITS } from '../utils/validation';

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'The email address is not valid.';
    case 'auth/user-disabled':
      return 'This account has been disabled in Firebase Authentication.';
    case 'auth/user-not-found':
      return 'No account was found with that email address.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose at least 6 characters.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console for project all-one-e3299. Please enable it under Authentication > Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please try again.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase. Please check your internet connection.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console. Add it under Authentication > Settings > Authorized domains.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

const inFlightProfiles = new Map<string, Promise<UserProfile>>();

export async function ensureUserProfile(user: User, preferredName?: string): Promise<UserProfile> {
  const uid = user.uid;
  const activePromise = inFlightProfiles.get(uid);
  if (activePromise) {
    return activePromise;
  }

  const work = (async (): Promise<UserProfile> => {
    // Force-free read of the current ID token claims so client payload matches Firestore security rules
    const tokenResult = await user.getIdTokenResult();
    const tokenEmail =
      typeof tokenResult.claims.email === 'string' ? tokenResult.claims.email.trim() : '';
    const email = (tokenEmail || user.email || '').trim();
    if (!email) {
      throw new Error('Your account does not provide an email address required for ALL ONE.');
    }

    const tokenEmailVerified = tokenResult.claims.email_verified === true;
    const ref = doc(db, 'users', uid);

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    }

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (existing.isActive) {
        try {
          await updateDoc(ref, { lastLogin: serverTimestamp() });
        } catch (error) {
          console.warn('Could not update lastLogin timestamp:', error);
        }
      }
      return existing;
    }

    const isVerifiedBootstrappedOwner =
      tokenEmailVerified && email.toLowerCase() === OWNER_EMAIL.toLowerCase();
    const role: UserRole = isVerifiedBootstrappedOwner ? 'Owner' : 'Student';
    const rawName = preferredName?.trim() || user.displayName?.trim() || email.split('@')[0] || 'Student';
    const displayName = clampString(rawName, FIELD_LIMITS.displayName);
    const photoURL = clampString(user.photoURL || '', FIELD_LIMITS.photoURL);

    const savedTheme = (
      typeof window !== 'undefined' ? window.localStorage.getItem('all-one-theme') : null
    ) as ThemePreference | null;
    const theme: ThemePreference =
      savedTheme === 'dark' || savedTheme === 'system' || savedTheme === 'light' ? savedTheme : 'light';

    const newProfile = {
      uid,
      displayName,
      email,
      photoURL,
      role,
      isActive: true,
      theme,
      preferredProgramme: '' as const,
      preferredBranchId: '',
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp(),
    };

    try {
      await setDoc(ref, newProfile);
    } catch (error) {
      // If another tab or listener created the profile at the exact same moment, read it instead of failing
      try {
        const retrySnap = await getDoc(ref);
        if (retrySnap.exists()) {
          return retrySnap.data() as UserProfile;
        }
      } catch {
        // Ignore retry read error and report the original create error below
      }
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }

    const createdSnap = await getDoc(ref);
    if (!createdSnap.exists()) {
      throw new Error('Failed to verify created user profile in Firestore.');
    }
    return createdSnap.data() as UserProfile;
  })();

  inFlightProfiles.set(uid, work);
  try {
    return await work;
  } finally {
    inFlightProfiles.delete(uid);
  }
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return ensureUserProfile(credential.user);
}

export async function signUpWithEmail(
  fullName: string,
  email: string,
  password: string
): Promise<{ profile: UserProfile; verificationSent: boolean }> {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = clampString(fullName, FIELD_LIMITS.displayName);
  await updateProfile(credential.user, { displayName: cleanName });

  let verificationSent = false;
  try {
    await sendEmailVerification(credential.user);
    verificationSent = true;
  } catch (err) {
    console.warn('Verification email could not be sent right now:', err);
  }

  const profile = await ensureUserProfile(credential.user, cleanName);
  return { profile, verificationSent };
}

export async function signInWithGooglePopup(): Promise<UserProfile> {
  const credential = await signInWithPopup(auth, googleProvider);
  return ensureUserProfile(credential.user);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('You must be signed in to request a verification email.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function updateOwnProfilePreferences(
  uid: string,
  updates: {
    displayName?: string;
    photoURL?: string;
    theme?: ThemePreference;
    preferredProgramme?: '' | ProgrammeId;
    preferredBranchId?: string;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) {
    payload.displayName = clampString(updates.displayName, FIELD_LIMITS.displayName);
  }
  if (updates.photoURL !== undefined) {
    payload.photoURL = clampString(updates.photoURL, FIELD_LIMITS.photoURL);
  }
  if (updates.theme !== undefined) {
    payload.theme = updates.theme;
  }
  if (updates.preferredProgramme !== undefined) {
    payload.preferredProgramme = updates.preferredProgramme;
  }
  if (updates.preferredBranchId !== undefined) {
    payload.preferredBranchId = clampString(updates.preferredBranchId, FIELD_LIMITS.id);
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
    if (updates.displayName && auth.currentUser && auth.currentUser.uid === uid) {
      await updateProfile(auth.currentUser, {
        displayName: clampString(updates.displayName, FIELD_LIMITS.displayName),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}
