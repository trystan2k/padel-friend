import { getBrowserClient } from '../../lib/supabase/client';

type GoogleSignInOptions = {
  /** Sanitized return path, carried through the OAuth callback. */
  next: string;
  setBusy: (busy: boolean) => void;
  setMessage: (key: string) => void;
};

/** The "Continue with Google" action shared by log in and create account. */
export function useGoogleSignIn({ next, setBusy, setMessage }: GoogleSignInOptions) {
  return async function signInWithGoogle() {
    setMessage('');
    setBusy(true);
    try {
      const callback = new URL('/auth/callback', window.location.origin);
      if (next !== '/dashboard') callback.searchParams.set('next', next);
      const { error } = await getBrowserClient().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callback.toString() }
      });
      if (error) {
        setMessage('googleSignInError');
        setBusy(false);
      }
      // No error means provider navigation is in progress; keep controls disabled.
    } catch {
      setMessage('googleSignInError');
      setBusy(false);
    }
  };
}
