/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { downloadNotificationText } from '../src/lib/download-notification-text';

test('shows size, remaining, speed and time left', () => {
  const n = downloadNotificationText({ name: 'Film.mp4', size: 2_000_000_000 }, 500_000_000, 5_000_000, 300, 2);
  assert.equal(n.title, 'Downloading Film.mp4');
  assert.equal(n.percent, 25);
  assert.match(n.text, /of 1\.9 GB/);
  assert.match(n.text, /4\.8 MB\/s/);
  assert.match(n.text, /05:00 left/);
  assert.match(n.big, /remaining/);
  assert.match(n.big, /2 more waiting/);
});

test('says so while the speed is not known yet', () => {
  const n = downloadNotificationText({ name: 'a', size: 1000 }, 0, 0, null, 0);
  assert.match(n.text, /0 B of/);
  assert.match(n.text, /Measuring speed/);
  assert.match(n.text, /Estimating time/);
  assert.equal(n.percent, 0);
});

test('never goes past the file size, and handles an unknown size', () => {
  assert.equal(downloadNotificationText({ name: 'a', size: 1000 }, 5000, 1, 0, 0).percent, 100);
  assert.equal(downloadNotificationText({ name: 'a', size: 0 }, 5000, 1, null, 0).percent, -1);
});
