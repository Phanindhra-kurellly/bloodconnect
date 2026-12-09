// Authentication and session state.
import {
  auth, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, updateProfile,
} from "./firebase.js";

export const currentUser = () => auth.currentUser;
export const onUser = (cb) => onAuthStateChanged(auth, cb);
// Resolves once Firebase has restored (or ruled out) a saved session.
export const sessionReady = () =>
  new Promise((resolve) => { const off = onAuthStateChanged(auth, (u) => { off(); resolve(u); }); });

export async function register(name, email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: name });
  await sendEmailVerification(cred.user).catch(() => {}); // can be re-sent from the profile page
  return cred.user;
}
export const login = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const logout = () => signOut(auth);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const resendVerification = () => sendEmailVerification(auth.currentUser);

// After the person clicks the email link, pull the new verified flag into the login token.
export async function refreshVerification() {
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser.emailVerified;
}

export function authErrorMessage(err) {
  switch (err?.code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email or password is incorrect.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try logging in.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Choose a password with at least 8 characters.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "No internet connection. Check your network and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}
