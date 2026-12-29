-- Tool courses: one in-depth, mostly hands-on course per outside tool. They sit on a "Tool studio" shelf,
-- open at any time, instead of in the fixed (children) or chosen (adults) course order.
alter table courses add column kind text not null default 'path' check (kind in ('path', 'tool'));
alter table courses add column tool_key text;
create index courses_kind_idx on courses (kind) where kind = 'tool';
