import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { AuditService } from '../audit/audit.service';

export const DATASETS: Record<string, { what: string; sql: string }> = {
  signups_by_week: { what: 'New accounts per week by role and age group', sql: `select to_char(date_trunc('week', created_at), 'YYYY-MM-DD') as week, role, coalesce(age_band, 'n/a') as age_band, count(*)::int as accounts from users group by 1, 2, 3 order by 1, 2, 3` },
  lesson_completions: { what: 'Completions and learners per lesson', sql: `select lesson_id, count(*) filter (where completed)::int as completions, count(distinct student_id)::int as learners from lesson_progress where not deleted group by 1 order by 1` },
  payments_by_month: { what: 'Successful payments per month and plan (totals only)', sql: `select to_char(date_trunc('month', paid_at), 'YYYY-MM') as month, plan_id, currency, count(*)::int as payments, sum(amount_minor)::bigint as total_minor from payments where status = 'succeeded' group by 1, 2, 3 order by 1, 2` },
  certificates_by_track: { what: 'Certificates issued per track per month', sql: `select to_char(date_trunc('month', issued_at), 'YYYY-MM') as month, track, count(*)::int as certificates from certificates group by 1, 2 order by 1, 2` },
};

const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

@Injectable()
export class ReportsService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  datasets() { return Object.entries(DATASETS).map(([key, d]) => ({ key, what: d.what })); }

  /** Aggregated rows only. No names, emails, ids of people or messages leave through here. */
  async dataset(actorId: string, key: string, format: 'csv' | 'json') {
    const d = DATASETS[key];
    if (!d) throw new NotFoundException('Unknown dataset');
    const { rows } = await this.db.query(d.sql);
    await this.audit.log({ actorId, action: 'export.dataset', entity: 'dataset', meta: { key, rows: rows.length } });
    if (format === 'json') return { key, rows };
    const cols = rows[0] ? Object.keys(rows[0]) : [];
    return { key, csv: [cols.join(','), ...rows.map((r: any) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') };
  }

  // ---------------- school invoices ----------------
  async schools() {
    const { rows } = await this.db.query(`select s.id, s.name, s.verified, (select count(distinct cs.student_id)::int from class_students cs join classes c on c.id = cs.class_id join users u on u.id = cs.student_id where c.school_id = s.id and not c.archived and u.status = 'active') as learners from schools s order by s.name`);
    return { schools: rows };
  }

  async issue(actorId: string, d: { schoolId: string; unitPriceMinor: number; periodStart: string; periodEnd: string; currency?: string; note?: string }) {
    const s = await this.db.query(`select id from schools where id = $1`, [d.schoolId]);
    if (!s.rows[0]) throw new NotFoundException('School not found');
    if (d.periodEnd < d.periodStart) throw new BadRequestException('The period ends before it starts');
    const n = (await this.db.query<{ n: number }>(`select count(distinct cs.student_id)::int n from class_students cs join classes c on c.id = cs.class_id join users u on u.id = cs.student_id where c.school_id = $1 and not c.archived and u.status = 'active'`, [d.schoolId])).rows[0].n;
    const seq = (await this.db.query<{ v: string }>(`select nextval('school_invoice_seq') v`)).rows[0].v;
    const number = `INV-${d.periodStart.slice(0, 4)}-${String(seq).padStart(4, '0')}`;
    const { rows } = await this.db.query(
      `insert into school_invoices (number, school_id, period_start, period_end, learners, unit_price_minor, amount_minor, currency, note, issued_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [number, d.schoolId, d.periodStart, d.periodEnd, n, d.unitPriceMinor, n * d.unitPriceMinor, (d.currency ?? 'GHS').toUpperCase(), d.note ?? null, actorId]);
    await this.audit.log({ actorId, action: 'invoice.issue', entity: 'school_invoice', entityId: rows[0].id, meta: { number, learners: n } });
    return this.get(rows[0].id);
  }

  private base = `select i.id, i.number, i.school_id as "schoolId", s.name as school, i.period_start::text as "periodStart", i.period_end::text as "periodEnd", i.learners, i.unit_price_minor as "unitPriceMinor", i.amount_minor as "amountMinor", i.currency, i.status, i.note, i.issued_at as "issuedAt", i.paid_at as "paidAt", i.paid_note as "paidNote" from school_invoices i join schools s on s.id = i.school_id`;
  async list(schoolOwnerId?: string) {
    const { rows } = await this.db.query(`${this.base} ${schoolOwnerId ? 'where s.created_by = $1' : ''} order by i.issued_at desc limit 200`, schoolOwnerId ? [schoolOwnerId] : []);
    return { invoices: rows };
  }
  async get(id: string, schoolOwnerId?: string) {
    const { rows } = await this.db.query(`${this.base} where i.id = $1 ${schoolOwnerId ? 'and s.created_by = $2' : ''}`, schoolOwnerId ? [id, schoolOwnerId] : [id]);
    if (!rows[0]) throw new NotFoundException('Invoice not found');
    return rows[0];
  }
  async mark(actorId: string, id: string, to: 'paid' | 'void', note?: string) {
    const inv = await this.get(id);
    if (inv.status !== 'issued') throw new ConflictException(`This invoice is already ${inv.status}`);
    await this.db.query(`update school_invoices set status = $2, paid_at = case when $2 = 'paid' then now() end, paid_note = $3 where id = $1`, [id, to, note ?? null]);
    await this.audit.log({ actorId, action: `invoice.${to}`, entity: 'school_invoice', entityId: id });
    return this.get(id);
  }
}
