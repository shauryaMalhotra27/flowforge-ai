import {
  Body,
  Controller,
  Delete,
  Get,
  Global,
  Injectable,
  Module,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard, Roles, RolesGuard, WorkspaceUser } from '../auth/auth.module';

@Injectable()
export class CredentialsService {
  constructor(private readonly prisma: PrismaService) {}

  private deriveKey(): Buffer {
    const raw = process.env.CREDENTIAL_MASTER_KEY || 'flowforge-32byte-master-key-dev01';
    return crypto.createHash('sha256').update(raw).digest();
  }

  encryptSecret(secretObject: Record<string, unknown>) {
    const key = this.deriveKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(secretObject);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      encryptedPayload: enc.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
    };
  }

  decryptSecret(record: { encryptedPayload: string; iv: string; authTag: string }): Record<string, any> {
    const key = this.deriveKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(record.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(record.authTag, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(record.encryptedPayload, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(dec.toString('utf8'));
  }

  listSafe(workspaceId: string) {
    return this.prisma.credential.findMany({
      where: { workspaceId },
      select: {
        id: true,
        name: true,
        providerType: true,
        maskedPreview: true,
        lastUsedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCredential(
    workspaceId: string,
    userId: string,
    input: {
      name: string;
      providerType: 'GEMINI' | 'RESEND' | 'SLACK_WEBHOOK' | 'HTTP_BEARER' | 'HTTP_API_KEY' | 'CRM_WEBHOOK';
      secretValue: string;
    },
  ) {
    const sealed = this.encryptSecret({ apiKey: input.secretValue });
    const tail = input.secretValue.slice(-4);
    const prefix = input.secretValue.slice(0, 3);
    const maskedPreview = `${prefix}****${tail}`;

    return this.prisma.credential.create({
      data: {
        workspaceId,
        name: input.name,
        providerType: input.providerType,
        encryptedPayload: sealed.encryptedPayload,
        iv: sealed.iv,
        authTag: sealed.authTag,
        maskedPreview,
        createdById: userId,
      },
      select: {
        id: true,
        name: true,
        providerType: true,
        maskedPreview: true,
        createdAt: true,
      },
    });
  }

  async deleteCredential(workspaceId: string, id: string) {
    await this.prisma.credential.deleteMany({ where: { id, workspaceId } });
    return { deleted: true };
  }
}

const CreateCredentialSchema = z.object({
  name: z.string().min(2).max(100),
  providerType: z.enum(['GEMINI', 'RESEND', 'SLACK_WEBHOOK', 'HTTP_BEARER', 'HTTP_API_KEY', 'CRM_WEBHOOK']),
  secretValue: z.string().min(6).max(2000),
});

@Controller('credentials')
@UseGuards(AuthGuard, RolesGuard)
export class CredentialsController {
  constructor(private readonly service: CredentialsService) {}

  @Get()
  list(@Req() req: { user: WorkspaceUser }) {
    return this.service.listSafe(req.user.workspaceId);
  }

  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post()
  create(
    @Req() req: { user: WorkspaceUser },
    @Body(new ZodValidationPipe(CreateCredentialSchema)) b: z.infer<typeof CreateCredentialSchema>,
  ) {
    return this.service.createCredential(req.user.workspaceId, req.user.sub, b);
  }

  @Roles('OWNER', 'ADMIN')
  @Delete(':id')
  remove(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    return this.service.deleteCredential(req.user.workspaceId, id);
  }
}

@Global()
@Module({
  controllers: [CredentialsController],
  providers: [CredentialsService],
  exports: [CredentialsService],
})
export class CredentialsModule {}
