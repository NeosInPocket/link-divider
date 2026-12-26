import test from 'node:test';
import { updateAssets } from './assets.js';

test('страница и модули ссылаются на текущие версии файлов', () => updateAssets(true));
