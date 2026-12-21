import { z } from 'zod';

export const createSchoolSchema = z.object({ name: z.string().trim().min(2).max(120) });
export const addTeacherSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });
export const createClassSchema = z.object({ schoolId: z.string().uuid(), name: z.string().trim().min(1).max(80) });
export const joinClassSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{8}$/, 'Class codes have 8 letters and numbers') });
export const previewQuerySchema = joinClassSchema;

export type CreateSchoolDto = z.infer<typeof createSchoolSchema>;
export type AddTeacherDto = z.infer<typeof addTeacherSchema>;
export type CreateClassDto = z.infer<typeof createClassSchema>;
export type JoinClassDto = z.infer<typeof joinClassSchema>;

export const campusSchema = z.object({ name: z.string().trim().min(2).max(80) }).strict();
export const classCampusSchema = z.object({ campusId: z.string().uuid().nullable() }).strict();
