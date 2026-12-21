import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { Activity, badgesOf, levelOf, streakOf, xpOf } from './gamification.logic';

@Injectable()
export class GamificationService {
  constructor(private readonly db: DatabaseService) {}

  async achievements(studentId: string, now = new Date()) {
    const [prog, quiz, days] = await Promise.all([
      this.db.query<{ completed: number; steps: number }>(
        `select count(*) filter (where completed)::int as completed, coalesce(sum(furthest_step), 0)::int as steps
           from lesson_progress where student_id = $1 and not deleted`, [studentId]),
      this.db.query<{ n: number }>(
        `select count(distinct quiz_id)::int as n from quiz_attempts where student_id = $1 and not deleted and score >= 100`, [studentId]),
      this.db.query<{ d: string }>(
        `select distinct to_char(day, 'YYYY-MM-DD') as d from (
           select (updated_at at time zone 'UTC')::date as day from lesson_progress where student_id = $1 and not deleted
           union select (attempted_at at time zone 'UTC')::date from quiz_attempts where student_id = $1 and not deleted) x`, [studentId]),
    ]);
    const activity: Activity = {
      completedLessons: prog.rows[0].completed,
      stepsDone: prog.rows[0].steps,
      correctQuizzes: quiz.rows[0].n,
      activeDays: days.rows.map((r) => r.d),
    };
    const xp = xpOf(activity);
    const streak = streakOf(activity.activeDays, now.toISOString().slice(0, 10));
    return { xp, ...levelOf(xp), streak, badges: badgesOf(activity, streak.best) };
  }
}
