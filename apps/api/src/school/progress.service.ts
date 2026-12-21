import { Injectable } from '@nestjs/common';
import { ContentService } from '../content/content.service';
import { DatabaseService } from '../db/database.service';

export interface ProgressSummary {
  studentId: string;
  lessonsCompleted: number;
  lessonsStarted: number;
  totalLessons: number;
  quizAttempts: number;
  quizAverage: number | null;
  projects: number;
  lastActive: string | null;
}

/** One place that turns raw sync tables into the numbers parents and teachers see. */
@Injectable()
export class ProgressService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService) {}

  async summaries(studentIds: string[]): Promise<Map<string, ProgressSummary>> {
    const out = new Map<string, ProgressSummary>();
    if (studentIds.length === 0) return out;
    const total = (await this.content.catalog()).lessons.length;
    const { rows } = await this.db.query<any>(
      `select u.id,
         coalesce((select count(*) from lesson_progress p where p.student_id = u.id and not p.deleted and p.completed), 0)::int as completed,
         coalesce((select count(*) from lesson_progress p where p.student_id = u.id and not p.deleted and p.furthest_step > 0), 0)::int as started,
         coalesce((select count(*) from quiz_attempts q where q.student_id = u.id and not q.deleted), 0)::int as attempts,
         (select round(avg(q.score))::int from quiz_attempts q where q.student_id = u.id and not q.deleted) as avg_score,
         coalesce((select count(*) from projects j where j.student_id = u.id and not j.deleted and j.conflict_of is null), 0)::int as projects,
         greatest(
           (select max(p.updated_at) from lesson_progress p where p.student_id = u.id),
           (select max(q.created_at) from quiz_attempts q where q.student_id = u.id),
           (select max(j.updated_at) from projects j where j.student_id = u.id)
         ) as last_active
       from users u where u.id = any($1::uuid[])`,
      [studentIds],
    );
    for (const r of rows) {
      out.set(r.id, {
        studentId: r.id,
        lessonsCompleted: r.completed,
        lessonsStarted: r.started,
        totalLessons: total,
        quizAttempts: r.attempts,
        quizAverage: r.avg_score,
        projects: r.projects,
        lastActive: r.last_active ? new Date(r.last_active).toISOString() : null,
      });
    }
    return out;
  }
}
