'use client';
import { RequireRole } from '../../auth-gate';
import { StudentHome } from '../../student-home';

export default function Page() {
  return <RequireRole roles={['student']}>{(signOut) => <StudentHome onSignOut={signOut} />}</RequireRole>;
}
