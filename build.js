'use strict';

const fs = require('node:fs');
const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const source = read('index.html');
for (const name of ['awards', 'directory', 'approvals']) {
  if (!source.includes(`<template id="sample-${name}">${read(`examples/${name}.csv`)}</template>`)) {
    throw Error(`Embedded sample differs from examples/${name}.csv`);
  }
}
const html = source.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}</style>`)
  .replace(/<script src="([a-z]+\.js)"><\/script>/g, (_, file) => `<script>\n${read(file)}</script>`);
fs.writeFileSync('False-Balance.html', html);
console.log('Built False-Balance.html with embedded examples, styles and scripts.');
