import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { PaystackClient, PaystackTransaction } from '../billing/paystack.client';
import { ContentService } from '../content/content.service';
import { DatabaseService } from '../db/database.service';
import { AuditService } from '../audit/audit.service';
import { isAdult, person } from '../grow/common';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
type Pick = { l: string; i: number };

/**
 * Certification exams. Questions are drawn on the server from the quiz steps of the course and graded on the server,
 * so a learner's device cannot report its own score. Each paid entry is one sitting.
 */
@Injectable()
export class ExamsService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService, private readonly paystack: PaystackClient, private readonly audit: AuditService) {}

  // ---------------- admin ----------------
  async create(adminId: string, d: { id: string; title: string; courseId: string; questions: number; minutes: number; passPercent: number; feeMinor: number; currency?: string }) {
    if ((await this.db.query('select 1 from exams where id = $1', [d.id])).rowCount) throw new ConflictException('An exam with that id exists');
    const pool = (await this.pool(d.courseId)).length;
    if (pool < d.questions) throw new BadRequestException(`That course has only ${pool} quiz questions; the exam asks for ${d.questions}`);
    await this.db.query(`insert into exams (id, title, course_id, questions, minutes, pass_percent, fee_minor, currency, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [d.id, d.title, d.courseId, d.questions, d.minutes, d.passPercent, d.feeMinor, (d.currency ?? 'GHS').toUpperCase(), adminId]);
    await this.audit.log({ actorId: adminId, action: 'exam.create', entity: 'exam', entityId: d.id });
    return { id: d.id, poolSize: pool };
  }
  async setActive(adminId: string, id: string, active: boolean) {
    const r = await this.db.query('update exams set active = $2 where id = $1', [id, active]);
    if (!r.rowCount) throw new NotFoundException();
    await this.audit.log({ actorId: adminId, action: active ? 'exam.enable' : 'exam.disable', entity: 'exam', entityId: id });
    return { id, active };
  }
  async adminList() {
    const { rows } = await this.db.query(`select e.id, e.title, e.course_id as "courseId", e.questions, e.minutes, e.pass_percent as "passPercent", e.fee_minor as "feeMinor", e.currency, e.active,
      (select count(*)::int from exam_entries x where x.exam_id = e.id and x.status <> 'pending') as sittings, (select count(*)::int from exam_entries x where x.exam_id = e.id and x.passed) as passes from exams e order by e.created_at desc`);
    return { exams: rows };
  }

  // ---------------- learners ----------------
  async list(userId: string) {
    const p = await person(this.db, userId);
    const who = p.role === 'parent' ? (await this.db.query('select student_id from parent_students where parent_id = $1', [userId])).rows.map((r: any) => r.student_id) : [userId];
    const exams = (await this.db.query(`select id, title, course_id as "courseId", questions, minutes, pass_percent as "passPercent", fee_minor as "feeMinor", currency from exams where active order by created_at`)).rows;
    const entries = (await this.db.query(`select id, exam_id as "examId", student_id as "studentId", reference, status, score, passed, certificate from exam_entries where student_id = any($1::uuid[]) and status <> 'failed' order by created_at desc`, [who])).rows;
    return { exams, entries, paymentsEnabled: this.paystack.enabled };
  }

  private async pool(courseId: string): Promise<Pick[]> {
    const cat = await this.content.catalog();
    const out: Pick[] = [];
    for (const l of cat.lessons.filter((x) => x.course === courseId)) {
      const { lesson } = await this.content.lesson(l.id);
      lesson.steps.forEach((s, i) => { if (s.type === 'quiz') out.push({ l: l.id, i }); });
    }
    return out;
  }

  /** The taker is the learner. An adult learner pays for themselves; a parent can pay for a linked child. */
  async enter(userId: string, examId: string, studentId?: string) {
    const payer = await person(this.db, userId);
    let takerId = userId;
    if (payer.role === 'parent') {
      if (!studentId) throw new BadRequestException('Choose which child');
      const link = await this.db.query('select 1 from parent_students where parent_id = $1 and student_id = $2', [userId, studentId]);
      if (!link.rowCount) throw new NotFoundException();
      takerId = studentId;
    } else if (payer.role !== 'student' || !isAdult(payer)) throw new ForbiddenException('Exams are bought by adult learners or by a parent');
    const exam = (await this.db.query<any>('select * from exams where id = $1 and active', [examId])).rows[0];
    if (!exam) throw new NotFoundException('Exam not found');
    await this.assertFinishedCourse(takerId, exam.course_id);
    const open = await this.db.query(`select 1 from exam_entries where student_id = $1 and exam_id = $2 and status in ('paid','started')`, [takerId, examId]);
    if (open.rowCount) throw new ConflictException('There is already a paid sitting waiting for this exam');
    const reference = `ex_${randomBytes(15).toString('base64url')}`;
    if (exam.fee_minor === 0) {
      const r = await this.db.query(`insert into exam_entries (exam_id, student_id, payer_id, reference, amount_minor, currency, status, paid_at) values ($1,$2,$3,$4,0,$5,'paid',now()) returning id`, [examId, takerId, userId, reference, exam.currency]);
      return { status: 'paid', entryId: r.rows[0].id, reference };
    }
    if (!this.paystack.enabled) throw new ServiceUnavailableException('Payments are not set up yet');
    if (!payer.email) throw new BadRequestException('This account has no email address');
    const r = await this.db.query(`insert into exam_entries (exam_id, student_id, payer_id, reference, amount_minor, currency) values ($1,$2,$3,$4,$5,$6) returning id`, [examId, takerId, userId, reference, exam.fee_minor, exam.currency]);
    try {
      const { authorizationUrl } = await this.paystack.initialize({ email: payer.email, amountMinor: exam.fee_minor, currency: exam.currency, reference, metadata: { product: 'desloop-exam', examId } });
      return { status: 'pending', entryId: r.rows[0].id, reference, authorizationUrl };
    } catch (err) {
      await this.db.query(`update exam_entries set status = 'failed' where reference = $1`, [reference]);
      throw err instanceof BadGatewayException ? err : new BadGatewayException('The payment provider could not be reached');
    }
  }

  private async assertFinishedCourse(studentId: string, courseId: string) {
    const cat = await this.content.catalog();
    const ids = cat.lessons.filter((l) => l.course === courseId).map((l) => l.id);
    const done = new Set((await this.db.query<{ lesson_id: string }>('select lesson_id from lesson_progress where student_id = $1 and completed and not deleted', [studentId])).rows.map((r) => r.lesson_id));
    if (!ids.length || !ids.every((id) => done.has(id))) throw new ForbiddenException('Finish every lesson in the course before the exam');
  }

  /** Called for references nobody else recognised. Safe to call twice. */
  async settle(tx: PaystackTransaction): Promise<boolean> {
    return this.db.tx(async (c) => {
      const { rows } = await c.query<{ id: string; amount_minor: number; currency: string; status: string; payer_id: string }>('select id, amount_minor, currency, status, payer_id from exam_entries where reference = $1 for update', [tx.reference]);
      const p = rows[0];
      if (!p) return false;
      if (p.status !== 'pending') return true;
      if (tx.status === 'failed' || tx.status === 'reversed') await c.query(`update exam_entries set status = 'failed' where id = $1`, [p.id]);
      else if (tx.status === 'success') {
        if (tx.amount !== p.amount_minor || String(tx.currency).toUpperCase() !== p.currency) await this.audit.log({ action: 'exam.amount_mismatch', entity: 'exam_entry', entityId: tx.reference }, c);
        else { await c.query(`update exam_entries set status = 'paid', paid_at = now() where id = $1`, [p.id]); await this.audit.log({ actorId: p.payer_id, action: 'exam.paid', entity: 'exam_entry', entityId: tx.reference }, c); }
      }
      return true;
    });
  }

  async verify(userId: string, reference: string) {
    const { rows } = await this.db.query<{ status: string }>('select status from exam_entries where reference = $1 and payer_id = $2', [reference, userId]);
    if (!rows[0]) throw new NotFoundException();
    if (rows[0].status === 'pending') await this.settle(await this.paystack.verify(reference));
    return { reference, status: (await this.db.query<{ status: string }>('select status from exam_entries where reference = $1', [reference])).rows[0].status };
  }

  // ---------------- sitting ----------------
  private async questionsFor(picked: Pick[]) {
    const out: { question: string; choices: string[] }[] = []; const answers: number[] = [];
    for (const p of picked) {
      const s: any = (await this.content.lesson(p.l)).lesson.steps[p.i];
      out.push({ question: s.question, choices: s.choices }); answers.push(s.answer);
    }
    return { out, answers };
  }

  async start(userId: string, entryId: string) {
    const e = (await this.db.query<any>(`select x.*, e.questions as qn, e.minutes, e.course_id, e.title from exam_entries x join exams e on e.id = x.exam_id where x.id = $1 and x.student_id = $2`, [entryId, userId])).rows[0];
    if (!e) throw new NotFoundException();
    if (e.status === 'started') {
      const left = e.minutes * 60_000 - (Date.now() - new Date(e.started_at).getTime());
      if (left > 0) return { entryId, title: e.title, minutes: e.minutes, msLeft: left, questions: (await this.questionsFor(e.picked)).out };
      await this.grade(e, []); throw new ConflictException('Time ran out. This sitting has been marked.');
    }
    if (e.status !== 'paid') throw new ConflictException('This entry is not ready to sit');
    const pool = await this.pool(e.course_id);
    for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const picked = pool.slice(0, e.qn);
    await this.db.query(`update exam_entries set status = 'started', started_at = now(), picked = $2 where id = $1 and status = 'paid'`, [entryId, JSON.stringify(picked)]);
    return { entryId, title: e.title, minutes: e.minutes, msLeft: e.minutes * 60_000, questions: (await this.questionsFor(picked)).out };
  }

  private async grade(e: any, given: number[]) {
    const { answers } = await this.questionsFor(e.picked);
    const right = answers.filter((a, i) => given[i] === a).length;
    const score = Math.round((right / answers.length) * 100);
    const exam = (await this.db.query<any>('select pass_percent from exams where id = $1', [e.exam_id])).rows[0];
    const passed = score >= exam.pass_percent;
    let code: string | null = null;
    if (passed) {
      for (let i = 0; i < 5 && !code; i++) {
        const c = Array.from({ length: 10 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
        try { const r = await this.db.query('insert into certificates (student_id, track, code) values ($1,$2,$3) on conflict (student_id, track) do nothing returning code', [e.student_id, `exam-${e.exam_id}`, c]); code = r.rows[0]?.code ?? (await this.db.query('select code from certificates where student_id = $1 and track = $2', [e.student_id, `exam-${e.exam_id}`])).rows[0].code; }
        catch (err: any) { if (err.code !== '23505') throw err; }
      }
    }
    await this.db.query(`update exam_entries set status = 'done', score = $2, passed = $3, certificate = $4 where id = $1`, [e.id, score, passed, code]);
    await this.audit.log({ actorId: e.student_id, action: 'exam.graded', entity: 'exam_entry', entityId: e.id, meta: { score, passed } });
    return { score, passed, correct: right, total: answers.length, certificate: code };
  }

  async submit(userId: string, entryId: string, given: number[]) {
    const e = (await this.db.query<any>(`select x.*, e.minutes from exam_entries x join exams e on e.id = x.exam_id where x.id = $1 and x.student_id = $2`, [entryId, userId])).rows[0];
    if (!e) throw new NotFoundException();
    if (e.status !== 'started') throw new ConflictException('This sitting is not open');
    const late = Date.now() - new Date(e.started_at).getTime() > (e.minutes + 1) * 60_000; // one minute of grace for slow networks
    return { ...(await this.grade(e, late ? [] : given)), ...(late ? { note: 'Time had run out, so the answers were not counted.' } : {}) };
  }
}
