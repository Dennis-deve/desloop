'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalRecord, SyncClient } from '@desloop/sync-client';
import { COLORS, FILE, H, STICKERS, TEMPLATES, W, isDesign, layer, makeItem, move, parseDoc, remove, toSvg, update, MAX_ITEMS, type Doc, type Item } from '../lib/design';

interface Saved { id: string; name: string; doc: Doc }
const KIND = '.kind';

/** Make posters, logos and cards. Saved on the device and synced like every other project. */
export function DesignStudio({ client, onExit }: { client: SyncClient; onExit: () => void }) {
  const [list, setList] = useState<Saved[]>([]);
  const [cur, setCur] = useState<Saved | null>(null);
  const load = useCallback(async () => {
    const all = (await client.listProjects()) as unknown as LocalRecord[];
    setList(all.map((p) => ({ id: p.id, d: p.data as unknown as { name: string; files: Record<string, string> } })).filter((p) => isDesign(p.d.files)).map((p) => ({ id: p.id, name: p.d.name, doc: parseDoc(p.d.files[FILE]) })));
  }, [client]);
  useEffect(() => { void load(); }, [load]);

  async function create(key: string) {
    const t = TEMPLATES.find((x) => x.key === key)!;
    const id = await client.saveProject({ name: t.name, files: { [FILE]: JSON.stringify(t.doc), [KIND]: 'design' } });
    await load(); setCur({ id, name: t.name, doc: t.doc });
  }
  if (cur) return <Editor key={cur.id} client={client} item={cur} onBack={async () => { setCur(null); await load(); }} />;
  return (
    <>
      <button className="ghost small" onClick={onExit}>← Back to lessons</button>
      <h2>🎨 Design studio</h2>
      <p>Make posters, logos and cards with shapes, words and stickers. Download them to print or share.</p>
      <section className="card reallife"><h3>🌍 Why this matters</h3><p style={{ margin: 0 }}>Every poster, app screen, logo and shop sign was designed by someone choosing colours, shapes and words so people notice it and understand it fast. Designers are part of every product team.</p></section>
      <h3>Start with an idea</h3>
      <ul className="grid two">{TEMPLATES.map((t) => (
        <li key={t.key} className="card" style={{ marginTop: 0 }}><h3 style={{ margin: 0 }}>{t.emoji} {t.name}</h3><p>{t.blurb}</p><button onClick={() => create(t.key)} data-testid={`new-design-${t.key}`}>Use this</button></li>
      ))}</ul>
      {list.length > 0 && <>
        <h3>My designs</h3>
        <ul data-testid="design-list" className="grid two">{list.map((s) => (
          <li key={s.id} className="card" style={{ marginTop: 0 }}><b>{s.name}</b>
            <div className="row" style={{ marginTop: 8 }}>
              <button onClick={() => setCur(s)}>Open</button>
              <button className="danger small" onClick={async () => { if (confirm(`Delete "${s.name}"?`)) { await client.deleteProject(s.id); await load(); } }}>Delete</button>
            </div></li>
        ))}</ul></>}
    </>
  );
}

function Editor({ client, item, onBack }: { client: SyncClient; item: Saved; onBack: () => void }) {
  const [doc, setDoc] = useState<Doc>(item.doc);
  const [name, setName] = useState(item.name);
  const [sel, setSel] = useState<string | null>(null);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ id: string; x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const cur = doc.items.find((i) => i.id === sel) ?? null;

  const save = useCallback(async (n: string, d: Doc) => {
    await client.saveProject({ id: item.id, name: n.trim() || 'Untitled', files: { [FILE]: JSON.stringify(d), [KIND]: 'design' } });
    setSaved(true);
  }, [client, item.id]);
  const change = (d: Doc, n = name) => { setDoc(d); setSaved(false); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void save(n, d), 600); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const add = (k: Item['kind'], extra: Partial<Item> = {}) => { if (doc.items.length >= MAX_ITEMS) return; const i = makeItem(k, extra); change({ ...doc, items: [...doc.items, i] }); setSel(i.id); };
  const at = (e: React.PointerEvent) => { const r = svgRef.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };

  function download(kind: 'svg' | 'png') {
    const svg = toSvg(doc); const base = (name.trim() || 'design').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) || 'design';
    const a = document.createElement('a');
    if (kind === 'svg') { a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); a.download = `${base}.svg`; a.click(); return; }
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const x = c.getContext('2d')!; x.drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => { if (!b) return; a.href = URL.createObjectURL(b); a.download = `${base}.png`; a.click(); }); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  return (
    <>
      <div className="row between">
        <button className="ghost small" onClick={async () => { if (timer.current) clearTimeout(timer.current); await save(name, doc); onBack(); }}>Save and go back</button>
        <span data-testid="design-save-state" style={{ fontWeight: 700 }}>{saved ? 'Saved on this device' : 'Saving…'}</span>
      </div>
      <input aria-label="Design name" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); change(doc, e.target.value); }} />
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', alignItems: 'start', marginTop: 8 }}>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} data-testid="design-canvas" role="img" aria-label="Your design" style={{ width: '100%', maxWidth: 360, borderRadius: 12, boxShadow: '0 0 0 2px var(--line)', touchAction: 'none', background: doc.bg }}
          onPointerMove={(e) => { if (!drag.current) return; const p = at(e); const dx = p.x - drag.current.x, dy = p.y - drag.current.y; drag.current = { ...drag.current, x: p.x, y: p.y }; setDoc((d) => move(d, drag.current!.id, dx, dy)); setSaved(false); }}
          onPointerUp={() => { if (drag.current) { drag.current = null; change(doc); } }}
          onPointerLeave={() => { if (drag.current) { drag.current = null; change(doc); } }}
          onPointerDown={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
          <rect width={W} height={H} fill={doc.bg} onPointerDown={() => setSel(null)} />
          {doc.items.map((i) => {
            const common = { onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); setSel(i.id); const p = at(e); drag.current = { id: i.id, x: p.x, y: p.y }; }, style: { cursor: 'grab' }, 'data-testid': `design-item-${i.id}` } as const;
            const ring = sel === i.id ? { stroke: '#2563eb', strokeWidth: 3, strokeDasharray: '6 4' } : {};
            if (i.kind === 'rect') return <rect key={i.id} {...common} {...ring} x={i.x - i.w / 2} y={i.y - i.h / 2} width={i.w} height={i.h} rx={12} fill={i.fill} />;
            if (i.kind === 'circle') return <ellipse key={i.id} {...common} {...ring} cx={i.x} cy={i.y} rx={i.w / 2} ry={i.h / 2} fill={i.fill} />;
            return <text key={i.id} {...common} x={i.x} y={i.y} fontSize={i.size} textAnchor="middle" dominantBaseline="central" fontWeight={800} fill={i.fill} style={{ cursor: 'grab', userSelect: 'none', textDecoration: sel === i.id ? 'underline dashed #2563eb' : undefined }}>{i.text}</text>;
          })}
        </svg>

        <div>
          <section className="card" style={{ marginTop: 0 }}>
            <h3 style={{ marginTop: 0 }}>Add</h3>
            <div className="row">
              <button onClick={() => add('text')} data-testid="add-text">🔤 Words</button>
              <button onClick={() => add('rect')} data-testid="add-rect">⬛ Box</button>
              <button onClick={() => add('circle')} data-testid="add-circle">⚫ Circle</button>
            </div>
            <div className="row" style={{ marginTop: 8 }}>{STICKERS.map((s) => <button key={s} className="ghost small" aria-label={`Add ${s}`} onClick={() => add('sticker', { text: s })}>{s}</button>)}</div>
            <p style={{ marginBottom: 4 }}><small>Page colour</small></p>
            <div className="row">{COLORS.map((c) => <button key={c} aria-label={`Page colour ${c}`} onClick={() => change({ ...doc, bg: c })} style={{ background: c, width: 32, height: 32, borderRadius: 16, border: '2px solid var(--line)', padding: 0 }} />)}</div>
          </section>

          {cur ? (
            <section className="card" data-testid="design-props">
              <h3 style={{ marginTop: 0 }}>Change the {cur.kind === 'text' ? 'words' : cur.kind === 'sticker' ? 'sticker' : 'shape'}</h3>
              {(cur.kind === 'text' || cur.kind === 'sticker') && <input aria-label="Words" data-testid="design-text" value={cur.text} maxLength={80} onChange={(e) => change(update(doc, cur.id, { text: e.target.value }))} />}
              {cur.kind !== 'sticker' && <div className="row" style={{ marginTop: 8 }}>{COLORS.map((c) => <button key={c} aria-label={`Colour ${c}`} onClick={() => change(update(doc, cur.id, { fill: c }))} style={{ background: c, width: 32, height: 32, borderRadius: 16, border: cur.fill === c ? '3px solid var(--brand)' : '2px solid var(--line)', padding: 0 }} />)}</div>}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="ghost small" onClick={() => change(cur.kind === 'text' || cur.kind === 'sticker' ? update(doc, cur.id, { size: cur.size + 6 }) : update(doc, cur.id, { w: cur.w + 15, h: cur.h + 15 }))}>➕ Bigger</button>
                <button className="ghost small" onClick={() => change(cur.kind === 'text' || cur.kind === 'sticker' ? update(doc, cur.id, { size: cur.size - 6 }) : update(doc, cur.id, { w: cur.w - 15, h: cur.h - 15 }))}>➖ Smaller</button>
                <button className="ghost small" onClick={() => change(layer(doc, cur.id, 1))}>⬆ Front</button>
                <button className="ghost small" onClick={() => change(layer(doc, cur.id, -1))}>⬇ Back</button>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                {([['⬅', -10, 0], ['⬆', 0, -10], ['⬇', 0, 10], ['➡', 10, 0]] as const).map(([l, dx, dy]) => <button key={l} className="ghost small" aria-label={`Move ${l}`} onClick={() => change(move(doc, cur.id, dx, dy))}>{l}</button>)}
                <button className="danger small" data-testid="design-delete" onClick={() => { change(remove(doc, cur.id)); setSel(null); }}>🗑 Delete</button>
              </div>
            </section>
          ) : <p><small>Tap something on the page to change it. Drag it to move it.</small></p>}

          <div className="row"><button onClick={() => download('png')} data-testid="design-png">⬇ Picture (PNG)</button><button className="ghost" onClick={() => download('svg')} data-testid="design-svg">⬇ SVG</button></div>
        </div>
      </div>
    </>
  );
}
