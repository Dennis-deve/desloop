import type { Role } from './session';

/** Where each kind of account lives. */
export const HOME: Record<Role, string> = {
  student: '/learn',
  parent: '/parent',
  teacher: '/teacher',
  school_admin: '/school',
  platform_admin: '/admin',
};
export const homePath = (role: Role | null | undefined) => (role ? HOME[role] ?? '/' : '/signin');
