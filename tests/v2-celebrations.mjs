import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { themeLook, turnEffect, winEffect } from '../v2/dev/js/score-impact.mjs';

test('each V2 palette has its own accent and a themed effect', () => {
    const source = readFileSync(new URL('../v2/dev/js/theme.js', import.meta.url), 'utf8');
    const themes = [...source.matchAll(/^    (\w+):\s*\{ label: .*swatch:/gm)].map(match => match[1]);
    assert.equal(themes.length, 12);
    const palettes = themes.map(id => themeLook(id));
    assert.deepEqual(palettes.map(look => look.name), themes);
    assert.equal(new Set(palettes.map(look => look.accent)).size, themes.length);
    assert.equal(new Set(palettes.map(look => look.shape)).size, 5);
});

test('accepted numeric visits scale without inventing triple hits', () => {
    const score = points => turnEffect({ points, darts: 3 }, { numeric: true });
    assert.equal(score(59), undefined);
    assert.equal(score(60).label, 'GOOD VISIT');
    assert.equal(score(100).art, 'fly');
    assert.equal(score(140).label, 'HIGH SCORE');
    assert.equal(score(180).art, 'three');
    assert.ok(score(180).duration > score(100).duration);
    assert.equal(turnEffect({ points: 180, bust: true }, { numeric: true }), undefined);
    assert.equal(turnEffect({ points: 120 }, { numeric: false }), undefined);
    assert.equal(turnEffect({ points: 60 }, { checkout: true }).label, 'CHECKOUT');
});

test('explicit beds, game highlights and winners have separate effects', () => {
    const turn = (...darts) => turnEffect({ points: 0 }, { darts });
    assert.equal(turn({ target: 20, multiplier: 3 }).value, 'T20');
    assert.equal(turn({ target: 'Bed' }).label, 'THREE IN A BED');
    assert.equal(turn({ target: 'Bull', multiplier: 2 }).label, 'DOUBLE BULL');
    assert.equal(turn({ target: 20, multiplier: 3, miss: true }), undefined);
    assert.equal(turn({ kind: 'triple', target: 17 }).value, 'T17');
    assert.equal(winEffect('Home').label, 'MATCH WINNER');
    assert.equal(winEffect('Home', true).label, 'LEG WON');
});
