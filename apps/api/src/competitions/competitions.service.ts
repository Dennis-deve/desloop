import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { evaluate, weekStart } from './challenges.logic';

@Injectable()
export class CompetitionsService {
  constructor(private readonly db: DatabaseService) {}

  async weekly(studentId: string, now = new Date()) {
    const start = weekStart(now);
    const end = new Date(start.getTime() + 7 * 86400_000);
    const [prog, quiz, days] = await Promise.all([
      this.db.query<{ lessons: number; steps: number }>(
        `select count(*) filter (where completed)::int as lessons, coalesce(sum(furthest_step), 0)::int as steps
           from lesson_progress where student_id = $1 and not deleted and updated_at >= $2 and updated_at < $3`, [studentId, start, end]),
      this.db.query<{ n: number }>(
        `select count(distinct quiz_id)::int as n from quiz_attempts
          where student_id = $1 and not deleted and score >= 100 and attempted_at >= $2 and attempted_at < $3`, [studentId, start, end]),
      this.db.query<{ n: number }>(
        `select count(distinct day)::int as n from (
           select (updated_at at time zone 'UTC')::date as day from lesson_progress where student_id = $1 and not deleted and updated_at >= $2 and updated_at < $3
           union select (attempted_at at time zone 'UTC')::date from quiz_attempts where student_id = $1 and not deleted and attempted_at >= $2 and attempted_at < $3) x`, [studentId, start, end]),
    ]);
    const challenges = evaluate({ lessons: prog.rows[0].lessons, steps: prog.rows[0].steps, activeDays: days.rows[0].n, perfectQuizzes: quiz.rows[0].n });
    return { weekStart: start.toISOString().slice(0, 10), weekEnd: new Date(end.getTime() - 1).toISOString().slice(0, 10), challenges, completed: challenges.filter((c) => c.done).length };
  }
}
