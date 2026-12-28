/** @jest-environment node */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MODELS = join(process.cwd(), 'lib/models');
const env = process.env as Record<string, string | undefined>;

const load = (nodeEnv: string) => {
  const before = env.NODE_ENV;
  env.NODE_ENV = nodeEnv;
  try {
    let options: Record<string, unknown> = {};
    jest.isolateModules(() => { options = require('@/lib/dbConnect').connectOptions; });
    return options;
  } finally {
    env.NODE_ENV = before;
  }
};

describe('the live database connection', () => {
  it('leaves indexes and collections alone when a live server starts', () => {
    expect(load('production')).toMatchObject({ autoIndex: false, autoCreate: false });
  });

  it('still creates them for development and tests', () => {
    expect(load('test')).toMatchObject({ autoIndex: true, autoCreate: true });
  });

  it('opens connections side by side, enough for one page, and closes them before the network does', () => {
    const options = load('production');
    expect(options.maxPoolSize).toBeGreaterThanOrEqual(12);
    expect(options.maxConnecting).toBe(options.maxPoolSize);
    expect(options.maxIdleTimeMS).toBeLessThan(350_000);
  });
});

describe('indexes in the housekeeping job', () => {
  it('knows every model that declares an index', () => {
    const { INDEXED_MODELS } = require('@/lib/db/liveIndexes') as typeof import('@/lib/db/liveIndexes');
    const listed = readFileSync(join(process.cwd(), 'lib/db/liveIndexes.ts'), 'utf8');
    const declaring = readdirSync(MODELS)
      .filter((file) => file.endsWith('.ts'))
      .filter((file) => /index\(|index: true|unique: true/.test(readFileSync(join(MODELS, file), 'utf8')));
    expect(declaring.length).toBeGreaterThan(20);
    expect(declaring.filter((file) => !listed.includes(`'@/lib/models/${file.replace(/\.ts$/, '')}'`))).toEqual([]);
    expect(INDEXED_MODELS).toHaveLength(declaring.length);
  });

  it('asks once per server, skips the models under a reviewed migration, and survives a refusal', async () => {
    jest.resetModules();
    const live = require('@/lib/db/liveIndexes') as typeof import('@/lib/db/liveIndexes');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const calls = live.INDEXED_MODELS.map((model) => {
      if (model.modelName === 'Blog') jest.spyOn(model.schema, 'get').mockReturnValue(false);
      const spy = jest.spyOn(model, 'createIndexes');
      return model.modelName === 'Tour'
        ? spy.mockRejectedValue(Object.assign(new Error('x'), { codeName: 'IndexOptionsConflict' }))
        : spy.mockResolvedValue(undefined);
    });
    const count = (name: string) => calls[live.INDEXED_MODELS.findIndex((model) => model.modelName === name)].mock.calls.length;

    expect(await live.ensureLiveIndexesOnce()).toEqual(['Tour: IndexOptionsConflict']);
    await live.ensureLiveIndexesOnce();
    expect([count('Booking'), count('Tour'), count('Blog')]).toEqual([1, 1, 0]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('starting a server', () => {
  const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

  it('does not load the code of every page before the first visitor gets one', () => {
    expect(source('next.config.ts')).toContain('experimental: { preloadEntriesOnStart: false }');
  });

  it('gives each scheduled job its own minute, so they share one server', () => {
    const minutes = ['keep-warm', 'revenue-maintenance']
      .map((job) => /schedule: '(\S+) \* \* \* \*'/.exec(source(`netlify/functions/${job}.mjs`))?.[1]);
    expect(minutes).toEqual(['*/5', '1-59/5']);
  });
});

describe('opening the connection while the server loads', () => {
  const run = (over: Record<string, string | undefined>, connect: jest.Mock) => {
    const before = { ...env };
    Object.assign(env, over);
    try {
      jest.isolateModules(() => {
        jest.doMock('@/lib/dbConnect', () => ({ __esModule: true, default: connect, isDatabaseAvailable: () => Boolean(env.MONGODB_URI) }));
        require('@/lib/db/openDatabaseEarly').openDatabaseEarly();
      });
    } finally {
      for (const key of Object.keys(over)) env[key] = before[key];
      jest.dontMock('@/lib/dbConnect');
    }
  };
  const live = { NODE_ENV: 'production', NEXT_PHASE: 'phase-production-server', MONGODB_URI: 'mongodb://example.invalid/x' };

  it('connects on a live server and lets the page report a failure', async () => {
    const connect = jest.fn().mockRejectedValue(new Error('down'));
    run(live, connect);
    await new Promise((resolve) => setImmediate(resolve));
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['during a build', { NEXT_PHASE: 'phase-production-build' }],
    ['in development', { NODE_ENV: 'development' }],
    ['without a database', { MONGODB_URI: '' }],
  ])('does nothing %s', (_when, over) => {
    const connect = jest.fn().mockResolvedValue(undefined);
    run({ ...live, ...over }, connect);
    expect(connect).not.toHaveBeenCalled();
  });
});
