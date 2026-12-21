import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';

export interface ApprovedInput { question: string; answer: string; ageBand?: '7-12' | '13-17' | 'adult' | null; active?: boolean }

/** Good answers written by your own team. The mentor treats them like lesson text, and they can seed the test set. */
@Injectable()
export class ApprovedAnswersService {
  constructor(private readonly db: DatabaseService) {}

  async list() {
    return (await this.db.query(`select id, question, answer, age_band as "ageBand", active, created_at as "createdAt" from approved_answers order by created_at desc limit 500`)).rows;
  }
  async create(by: string, i: ApprovedInput) {
    const r = await this.db.query(`insert into approved_answers (question, answer, age_band, created_by) values ($1,$2,$3,$4) returning id`, [i.question, i.answer, i.ageBand ?? null, by]);
    return { id: r.rows[0].id };
  }
  async update(id: string, i: ApprovedInput) {
    const r = await this.db.query(`update approved_answers set question=$2, answer=$3, age_band=$4, active=$5 where id=$1`, [id, i.question, i.answer, i.ageBand ?? null, i.active ?? true]);
    if (!r.rowCount) throw new NotFoundException();
    return { ok: true };
  }
  async remove(id: string) { await this.db.query('delete from approved_answers where id = $1', [id]); return { ok: true }; }
  /** What the AI search index receives. */
  async docs() {
    return (await this.db.query(`select id, question, answer from approved_answers where active order by created_at limit 200`)).rows
      .map((r: { id: string; question: string; answer: string }) => ({ id: `qa-${r.id}`, title: `Approved answer: ${r.question}`.slice(0, 120), text: `${r.question} ${r.answer}`.slice(0, 4000) }));
  }
}
