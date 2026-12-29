import { Body, Controller, Delete, Get, HttpCode, Ip, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { AuditService } from '../audit/audit.service';
import { ZodPipe } from '../common/zod.pipe';
import { TOOLS } from '../connect/environments';
import { DatabaseService } from '../db/database.service';
import { CURRICULUM, CurriculumCourse, TOOL_CURRICULUM, curriculumById, defaultPrompt } from './curriculum';
import { CourseBuilderService } from './course-builder.service';

const idParam = z.string().regex(/^[a-z0-9-]{3,40}$/);
const promptSchema = z.object({ body: z.string().trim().min(20).max(2000) }).strict();
const toolName = (k: string) => (k === 'inapp' ? 'In-app lab' : TOOLS.find((t) => t.key === k)?.name ?? k);
const publicShape = (c: CurriculumCourse) => ({
  id: c.id, title: c.title, path: c.path, position: c.position, band: c.band, level: c.level, free: c.free, weeks: c.weeks, summary: c.summary, outcomes: c.outcomes,
  code: c.code ?? null, trackName: c.trackName ?? null, ages: c.ages ?? null, studio: c.studio ?? null, detail: c.detail ?? null, projects: c.projects ?? [], offline: c.offline ?? null, framework: c.framework ?? null,
  outline: c.outline.map((x, i) => ({ week: i + 1, title: x.title, goal: x.goal, tool: toolName(x.tool) })),
  kind: c.kind ?? 'path', toolKey: c.toolKey ?? null,
});
/** Tool courses also show the hands-on tasks of each week, the feature checklist and the final project. */
const toolShape = (c: CurriculumCourse) => ({
  ...publicShape(c), features: c.features ?? [], finalProject: c.finalProject ?? '',
  outline: c.outline.map((x, i) => ({ week: i + 1, title: x.title, goal: x.goal, tool: toolName(x.tool), tasks: c.toolTasks?.[i]?.tasks ?? [], check: c.toolTasks?.[i]?.check ?? '' })),
});

@Controller()
export class CurriculumController {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService, private readonly builder: CourseBuilderService) {}

  /** The curriculum as learners and parents see it. `live` means the course is switched on in the app. */
  @Public() @Get('curriculum')
  async list() {
    const live = new Set((await this.db.query<{ id: string }>('select id from courses where active')).rows.map((r) => r.id));
    return { courses: CURRICULUM.map((c) => ({ ...publicShape(c), live: live.has(c.id) })), toolCourses: TOOL_CURRICULUM.map((c) => ({ ...toolShape(c), live: live.has(c.id) })) };
  }

  /** For the admin: every course with its targeted builder prompt (the saved edit, or the default), and where the build stands. */
  @Roles('platform_admin') @Get('studio/curriculum')
  async admin() {
    const saved = new Map((await this.db.query<{ course_id: string; body: string }>('select course_id, body from curriculum_prompts')).rows.map((r) => [r.course_id, r.body]));
    const plans = new Map((await this.db.query<{ course_id: string; id: string }>('select course_id, id from course_plans')).rows.map((r) => [r.course_id, r.id]));
    return { courses: [...CURRICULUM, ...TOOL_CURRICULUM].map((c) => ({ ...publicShape(c), prompt: saved.get(c.id) ?? defaultPrompt(c), custom: saved.has(c.id), planId: plans.get(c.id) ?? null })) };
  }

  @Roles('platform_admin') @Put('studio/curriculum/:id/prompt')
  async save(@CurrentUser() u: AuthUser, @Param('id', new ZodPipe(idParam)) id: string, @Body(new ZodPipe(promptSchema)) d: z.infer<typeof promptSchema>, @Ip() ip: string) {
    if (!curriculumById(id)) throw new NotFoundException();
    await this.db.query(`insert into curriculum_prompts (course_id, body, updated_by) values ($1,$2,$3) on conflict (course_id) do update set body = $2, updated_by = $3, updated_at = now()`, [id, d.body, u.id]);
    await this.db.query('update course_plans set extra = $2, updated_at = now() where course_id = $1', [id, d.body]); // keep an existing plan in step
    await this.audit.log({ actorId: u.id, action: 'studio.curriculum_prompt_saved', entity: 'course', entityId: undefined, ip, meta: { courseId: id } });
    return { prompt: d.body, custom: true };
  }

  /** Go back to the built-in prompt. */
  @Roles('platform_admin') @HttpCode(200) @Delete('studio/curriculum/:id/prompt')
  async reset(@CurrentUser() u: AuthUser, @Param('id', new ZodPipe(idParam)) id: string, @Ip() ip: string) {
    const c = curriculumById(id); if (!c) throw new NotFoundException();
    await this.db.query('delete from curriculum_prompts where course_id = $1', [id]);
    await this.audit.log({ actorId: u.id, action: 'studio.curriculum_prompt_reset', entity: 'course', entityId: undefined, ip, meta: { courseId: id } });
    return { prompt: defaultPrompt(c), custom: false };
  }

  /** Starts the Course builder for this course using its (possibly edited) prompt. The planner writes the plan; lessons are still drafts. */
  @Roles('platform_admin') @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(201) @Post('studio/curriculum/:id/start')
  async start(@CurrentUser() u: AuthUser, @Param('id', new ZodPipe(idParam)) id: string, @Ip() ip: string) {
    const c = curriculumById(id); if (!c) throw new NotFoundException();
    const saved = (await this.db.query<{ body: string }>('select body from curriculum_prompts where course_id = $1', [id])).rows[0]?.body;
    return this.builder.create(u.id, { courseId: c.id, title: c.title, goal: c.goal, band: c.band as any, level: c.level, weeks: c.weeks, extra: saved ?? defaultPrompt(c) }, ip);
  }
}
