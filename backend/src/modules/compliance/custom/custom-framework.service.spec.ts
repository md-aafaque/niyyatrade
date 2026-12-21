/* eslint-disable @typescript-eslint/no-unsafe-assignment -- Jest asymmetric matchers (expect.objectContaining) are typed any */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CustomFrameworkService } from './custom-framework.service';
import { MAX_CUSTOM_FRAMEWORKS } from './custom-framework.schema';
import type { PrismaService } from '../../prisma/prisma.service';
import type { ComplianceService } from '../compliance.service';

const OWNER = '11111111-1111-4111-8111-111111111111';
const FRAMEWORK_ID = '22222222-2222-4222-8222-222222222222';

const input = {
  name: 'Low debt',
  rules: { debt_to_equity: { threshold: 25 } },
};

function setup() {
  const prisma = {
    framework: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((args: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: FRAMEWORK_ID, ...args.data }),
      ),
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn((args: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: FRAMEWORK_ID, ...args.data }),
      ),
      delete: jest.fn().mockResolvedValue({}),
    },
  };
  const compliance = { preview: jest.fn() };
  const service = new CustomFrameworkService(
    prisma as unknown as PrismaService,
    compliance as unknown as ComplianceService,
  );
  return { prisma, compliance, service };
}

describe('CustomFrameworkService', () => {
  describe('create', () => {
    it('stores the framework as engine rules owned by the caller', async () => {
      const { prisma, service } = setup();
      const created = await service.create(OWNER, input);

      const { data } = prisma.framework.create.mock.calls[0][0];
      expect(data.ownerId).toBe(OWNER);
      expect(data.slug).toMatch(/^custom-[0-9a-f-]{36}$/);
      expect(data.defaultRules).toEqual({
        rules: {
          debt_to_equity: expect.objectContaining({
            ruleId: 'debt_to_equity',
            type: 'percentage',
            threshold: 25,
          }),
        },
      });
      expect(created.isCustom).toBe(true);
    });

    it(`refuses more than ${MAX_CUSTOM_FRAMEWORKS} frameworks per user`, async () => {
      const { prisma, service } = setup();
      prisma.framework.count.mockResolvedValue(MAX_CUSTOM_FRAMEWORKS);
      await expect(service.create(OWNER, input)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.framework.create).not.toHaveBeenCalled();
    });
  });

  describe('ownership', () => {
    it("can't update a framework the caller doesn't own", async () => {
      const { prisma, service } = setup();
      await expect(
        service.update(OWNER, FRAMEWORK_ID, input),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.framework.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: FRAMEWORK_ID, ownerId: OWNER },
        }),
      );
      expect(prisma.framework.update).not.toHaveBeenCalled();
    });

    it("can't delete a framework the caller doesn't own", async () => {
      const { prisma, service } = setup();
      await expect(service.remove(OWNER, FRAMEWORK_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.framework.delete).not.toHaveBeenCalled();
    });

    it('updates the rules when the caller owns the framework', async () => {
      const { prisma, service } = setup();
      prisma.framework.findFirst.mockResolvedValue({ id: FRAMEWORK_ID });
      await service.update(OWNER, FRAMEWORK_ID, {
        name: 'Stricter',
        rules: { debt_to_equity: { threshold: 20 } },
      });
      const { data } = prisma.framework.update.mock.calls[0][0];
      expect(data.name).toBe('Stricter');
      expect(
        (
          data.defaultRules as {
            rules: { debt_to_equity: { threshold: number } };
          }
        ).rules.debt_to_equity.threshold,
      ).toBe(20);
    });

    it('lists only the caller’s frameworks', async () => {
      const { prisma, service } = setup();
      await service.list(OWNER);
      expect(prisma.framework.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { ownerId: OWNER } }),
      );
    });
  });
});
