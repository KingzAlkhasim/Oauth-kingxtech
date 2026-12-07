import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slugFromSiteHost, publishedSiteUrl } from '../src/services/siteHost.js';

test('slugFromSiteHost reads one project label', () => {
  assert.equal(slugFromSiteHost('my-shop.site.kingxtech.name.ng'), 'my-shop');
  assert.equal(slugFromSiteHost('My-Shop.SITE.kingxtech.name.ng:443'), 'my-shop');
  assert.equal(slugFromSiteHost('a1.site.kingxtech.name.ng.'), 'a1');
});

test('slugFromSiteHost refuses everything else', () => {
  assert.equal(slugFromSiteHost('site.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost('a.b.site.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost('-x.site.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost('x_y.site.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost('evilsite.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost('x.site.kingxtech.name.ng.evil.com'), null);
  assert.equal(slugFromSiteHost('www.site.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost('auth.site.kingxtech.name.ng'), null);
  assert.equal(slugFromSiteHost(''), null);
  assert.equal(slugFromSiteHost(undefined), null);
  assert.equal(slugFromSiteHost(`${'a'.repeat(64)}.site.kingxtech.name.ng`), null);
});

test('publishedSiteUrl uses the subdomain only when enabled and valid', () => {
  assert.equal(publishedSiteUrl('my-shop', true), 'https://my-shop.site.kingxtech.name.ng/');
  assert.equal(publishedSiteUrl('my-shop', false), 'https://site.kingxtech.name.ng/my-shop/');
  assert.equal(publishedSiteUrl('www', true), 'https://site.kingxtech.name.ng/www/');
});
