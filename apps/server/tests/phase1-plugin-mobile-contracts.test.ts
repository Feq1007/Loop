import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  AssetListResponseSchema,
  MobileHomeResponseSchema,
  MobileHubCardResponseSchema,
  PluginByCategoryResponseSchema,
  PluginListResponseSchema,
  PluginRecordListResponseSchema,
  PluginRecordResponseSchema,
  PushDeviceListResponseSchema,
  PushDeviceResponseSchema,
  ReverseWealthLedgerRecordResponseSchema,
  SentinelAlertsResponseSchema,
  SentinelSweepResponseSchema,
  UploadMobileAttachmentResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 plugin, mobile and sentinel contracts', () => {
  it('validates plugin registry, hub card, ledger records and reversal', async () => {
    const plugins = await app!.inject({ method: 'GET', url: '/api/v1/plugins' });
    expect(plugins.statusCode).toBe(200);
    const pluginList = PluginListResponseSchema.parse(plugins.json()).data;
    expect(pluginList.length).toBeGreaterThanOrEqual(1);

    const category = pluginList.find((p) => p.categoryDir)?.categoryDir;
    expect(category).toBeTruthy();
    const byCategory = await app!.inject({
      method: 'GET',
      url: `/api/v1/plugins/resolve-category?categoryDir=${encodeURIComponent(category!)}`,
    });
    expect(byCategory.statusCode).toBe(200);
    expect(PluginByCategoryResponseSchema.parse(byCategory.json()).data?.categoryDir).toBe(category);

    const hubCard = await app!.inject({
      method: 'GET',
      url: '/api/v1/plugins/wealth-ledger/mobile/hub-card',
    });
    expect(hubCard.statusCode).toBe(200);
    expect(MobileHubCardResponseSchema.parse(hubCard.json()).data.pluginId).toBe('wealth-ledger');

    const before = await app!.inject({
      method: 'GET',
      url: '/api/v1/plugins/wealth-ledger/records?recordType=ledger_entry',
    });
    expect(before.statusCode).toBe(200);
    PluginRecordListResponseSchema.parse(before.json());

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wealth-ledger/records',
      payload: {
        date: '2026-12-19',
        direction: 'expense',
        category: '餐饮',
        amount: 12.5,
        merchant: 'contract merchant',
        note: 'contract record',
      },
    });
    expect(created.statusCode).toBe(200);
    const record = PluginRecordResponseSchema.parse(created.json()).data;
    expect(record.pluginId).toBe('wealth-ledger');

    const reversed = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/wealth-ledger/records/${record.id}/reverse`,
      payload: { reason: 'contract reversal' },
    });
    expect(reversed.statusCode).toBe(200);
    const reverseBody = ReverseWealthLedgerRecordResponseSchema.parse(reversed.json()).data;
    expect(reverseBody.original.dataJson.reversed).toBe(true);
    expect(reverseBody.reversal.recordType).toBe('ledger_reversal');
  });

  it('validates mobile home, device registration, attachment upload and assets', async () => {
    const home = await app!.inject({ method: 'GET', url: '/api/v1/mobile/home' });
    expect(home.statusCode).toBe(200);
    MobileHomeResponseSchema.parse(home.json());

    const device = await app!.inject({
      method: 'POST',
      url: '/api/v1/mobile/devices',
      payload: {
        deviceId: 'contract-device',
        platform: 'ios',
        pushToken: 'ExponentPushToken[contract]',
        deviceName: 'Contract Device',
      },
    });
    expect(device.statusCode).toBe(200);
    expect(PushDeviceResponseSchema.parse(device.json()).data.deviceId).toBe('contract-device');

    const devices = await app!.inject({ method: 'GET', url: '/api/v1/mobile/devices' });
    expect(devices.statusCode).toBe(200);
    expect(PushDeviceListResponseSchema.parse(devices.json()).data.length).toBeGreaterThanOrEqual(1);

    const uploaded = await app!.inject({
      method: 'POST',
      url: '/api/v1/mobile/attachments',
      payload: {
        fileName: 'contract.txt',
        mimeType: 'text/plain',
        base64Data: Buffer.from('phase1 mobile contract').toString('base64'),
        createIdeaTitle: 'mobile contract capture',
      },
    });
    expect(uploaded.statusCode).toBe(200);
    const uploadBody = UploadMobileAttachmentResponseSchema.parse(uploaded.json()).data;
    expect(uploadBody.relPath).toContain('01_idea记录');
    expect(uploadBody.asset.title).toBe('mobile contract capture');
    expect(uploadBody.createdIdea?.id).toBeTruthy();

    const assets = await app!.inject({ method: 'GET', url: '/api/v1/assets' });
    expect(assets.statusCode).toBe(200);
    expect(AssetListResponseSchema.parse(assets.json()).data.some((a) => a.id === uploadBody.asset.id)).toBe(true);
  });

  it('validates sentinel alerts and sweep responses', async () => {
    const alerts = await app!.inject({ method: 'GET', url: '/api/v1/sentinel/alerts' });
    expect(alerts.statusCode).toBe(200);
    SentinelAlertsResponseSchema.parse(alerts.json());

    const sweep = await app!.inject({
      method: 'POST',
      url: '/api/v1/sentinel/sweep',
      payload: { notifyMobile: false, force: true },
    });
    expect(sweep.statusCode).toBe(200);
    const sweepBody = SentinelSweepResponseSchema.parse(sweep.json()).data;
    expect(sweepBody.scannedAt).toBeTruthy();
    expect(Array.isArray(sweepBody.alerts)).toBe(true);
  });
});
