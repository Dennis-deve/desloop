import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../db/database.service';

/** Public event pages. No child data is involved: registrants are whoever fills the form, and the form asks for the least needed. */
@Injectable()
export class EventsService {
  constructor(private readonly db: DatabaseService, private readonly audit: AuditService) {}

  private async packages(eventId: string) {
    const r = await this.db.query(
      `select id, name, price_minor, was_minor, currency, perks, best from event_packages where event_id = $1 order by position, price_minor`, [eventId]);
    return r.rows.map((p) => ({ id: p.id, name: p.name, priceMinor: p.price_minor, wasMinor: p.was_minor, currency: p.currency, perks: p.perks, best: p.best }));
  }
  private shape(e: any, packages: unknown[]) {
    return { id: e.id, title: e.title, tagline: e.tagline, startsAt: e.starts_at, venue: e.venue, mapUrl: e.map_url, whatsapp: e.whatsapp, published: e.published, packages };
  }

  /** The next published event that has not finished. */
  async current() {
    const r = await this.db.query(`select * from events where published and starts_at > now() - interval '1 day' order by starts_at limit 1`);
    if (!r.rows[0]) return { event: null };
    return { event: this.shape(r.rows[0], await this.packages(r.rows[0].id)) };
  }
  async create(adminId: string, d: any) {
    const e = await this.db.query(
      `insert into events (title, tagline, starts_at, venue, map_url, whatsapp) values ($1,$2,$3,$4,$5,$6) returning *`,
      [d.title, d.tagline, d.startsAt, d.venue, d.mapUrl ?? null, d.whatsapp ?? null]);
    let i = 0;
    for (const p of d.packages) {
      await this.db.query(`insert into event_packages (event_id, name, price_minor, was_minor, perks, best, position) values ($1,$2,$3,$4,$5,$6,$7)`,
        [e.rows[0].id, p.name, p.priceMinor, p.wasMinor ?? null, JSON.stringify(p.perks), p.best, i++]);
    }
    await this.audit.log({ actorId: adminId, action: 'event.created', entity: 'event', entityId: e.rows[0].id as string });
    return this.shape(e.rows[0], await this.packages(e.rows[0].id));
  }
  async list() {
    const r = await this.db.query(
      `select e.*, (select count(*)::int from event_registrations g where g.event_id = e.id) as registrations,
              (select round(avg(rating), 1)::float from event_feedback f where f.event_id = e.id) as rating
         from events e order by starts_at desc`);
    return { events: r.rows.map((e) => ({ ...this.shape(e, []), registrations: e.registrations, rating: e.rating })) };
  }
  async publish(adminId: string, id: string, published: boolean) {
    const r = await this.db.query(`update events set published = $2 where id = $1 returning id`, [id, published]);
    if (!r.rows[0]) throw new NotFoundException('Event not found');
    await this.audit.log({ actorId: adminId, action: published ? 'event.published' : 'event.unpublished', entity: 'event', entityId: id });
    return { ok: true };
  }
  async registrations(id: string) {
    const r = await this.db.query(
      `select g.id, g.name, g.phone, g.email, g.mode, g.status, g.created_at, p.name as package
         from event_registrations g join event_packages p on p.id = g.package_id where g.event_id = $1 order by g.created_at desc`, [id]);
    const f = await this.db.query(`select rating, message, name, created_at from event_feedback where event_id = $1 order by created_at desc`, [id]);
    return { registrations: r.rows, feedback: f.rows };
  }
  async markPaid(adminId: string, regId: string) {
    const r = await this.db.query(`update event_registrations set status = 'paid' where id = $1 returning id`, [regId]);
    if (!r.rows[0]) throw new NotFoundException('Registration not found');
    await this.audit.log({ actorId: adminId, action: 'event.registration_paid', entity: 'event', entityId: regId });
    return { ok: true };
  }
  async register(eventId: string, d: any) {
    const e = await this.db.query(`select id from events where id = $1 and published`, [eventId]);
    const p = await this.db.query(`select id from event_packages where id = $1 and event_id = $2`, [d.packageId, eventId]);
    if (!e.rows[0] || !p.rows[0]) throw new NotFoundException('Event or package not found');
    await this.db.query(`insert into event_registrations (event_id, package_id, name, phone, email, mode) values ($1,$2,$3,$4,$5,$6)`,
      [eventId, d.packageId, d.name, d.phone, d.email ?? null, d.mode]);
    return { ok: true, message: 'You are registered. The organiser will contact you about payment.' };
  }
  async feedback(eventId: string, d: any) {
    const e = await this.db.query(`select id from events where id = $1 and published`, [eventId]);
    if (!e.rows[0]) throw new NotFoundException('Event not found');
    await this.db.query(`insert into event_feedback (event_id, rating, message, name, contact) values ($1,$2,$3,$4,$5)`,
      [eventId, d.rating, d.message, d.name ?? null, d.contact ?? null]);
    return { ok: true };
  }
}
