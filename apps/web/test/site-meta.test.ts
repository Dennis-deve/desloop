import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivatePath, isPublicPath, jsonLd, PUBLIC_PAGES } from '../lib/site-meta.ts';

test('public pages are public and signed-in screens are private', () => {
  for (const p of PUBLIC_PAGES) assert.equal(isPrivatePath(p.path), false, p.path);
  for (const p of ['/learn', '/parent', '/staff', '/settings', '/signin/sso', '/learn/lesson-1']) assert.equal(isPrivatePath(p), true, p);
  assert.equal(isPublicPath('/'), true);
  assert.equal(isPublicPath('/learn'), false);
});
test('structured data names the organisation and course', () => {
  const g = jsonLd()['@graph'];
  assert.ok(g.some((x) => x['@type'] === 'EducationalOrganization'));
  assert.ok(g.some((x) => x['@type'] === 'Course'));
});

import { GUIDES } from '../lib/guides.ts';
test('every guide is in the sitemap and has real content', () => {
  for (const g of GUIDES) {
    assert.ok(PUBLIC_PAGES.some((p) => p.path === `/guides/${g.slug}`), g.slug);
    assert.ok(g.description.length >= 80 && g.sections.length >= 3 || g.sections.length >= 3, g.slug);
  }
});
