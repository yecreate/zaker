// The only parts of Firebase that Zaker uses. cloud/vendor/build.sh turns this into web/js/vendor/firebase.js.
export { deleteApp, initializeApp } from 'firebase/app';
export {
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, initializeAuth,
  OAuthProvider, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithCredential,
  signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
export {
  arrayRemove, arrayUnion, collection, connectFirestoreEmulator, deleteField, doc, getDocsFromServer, initializeFirestore, onSnapshot, query,
  runTransaction, serverTimestamp, where, writeBatch,
} from 'firebase/firestore';
