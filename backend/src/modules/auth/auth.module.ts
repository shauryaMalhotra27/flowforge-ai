import {
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Module,
  Post,
  Req,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
  Body,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface WorkspaceUser {
  sub: string;
  workspaceId: string;
  email: string;
  role: 'OWNER' | 'ADMIN' | 'BUILDER' | 'VIEWER';
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Array<WorkspaceUser['role']>) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers.authorization as string | undefined;
    const queryToken = req.query?.token as string | undefined;
    const raw = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : queryToken;
    if (!raw) throw new UnauthorizedException('Missing access token');
    try {
      req.user = this.jwt.verify<WorkspaceUser>(raw, {
        secret: process.env.JWT_SECRET || 'flowforge-dev-access-secret-32chars-min',
      });
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Array<WorkspaceUser['role']>>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const user = context.switchToHttp().getRequest().user as WorkspaceUser | undefined;
    if (!user || !roles.includes(user.role)) throw new ForbiddenException('Insufficient permissions');
    return true;
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  private hash(raw: string) {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  private async issueTokens(user: {
    id: string;
    workspaceId: string;
    email: string;
    fullName: string;
    role: 'OWNER' | 'ADMIN' | 'BUILDER' | 'VIEWER';
  }) {
    const accessToken = this.jwt.sign(
      { sub: user.id, workspaceId: user.workspaceId, email: user.email, role: user.role },
      { secret: process.env.JWT_SECRET || 'flowforge-dev-access-secret-32chars-min', expiresIn: '2h' },
    );
    const refreshToken = this.jwt.sign(
      { sub: user.id, jti: crypto.randomUUID() },
      { secret: process.env.JWT_REFRESH_SECRET || 'flowforge-dev-refresh-secret-32chars-min', expiresIn: '7d' },
    );
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hash(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        workspaceId: user.workspaceId,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  async register(input: { workspaceName: string; fullName: string; email: string; password: string }) {
    const email = input.email.toLowerCase();
    const existing = await this.prisma.user.findFirst({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');

    const slugBase = input.workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const slug = `${slugBase || 'ws'}-${crypto.randomBytes(2).toString('hex')}`;
    const passwordHash = await bcrypt.hash(input.password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          name: input.workspaceName,
          slug,
          webhookSigningSecret: `whsec_${crypto.randomBytes(16).toString('hex')}`,
        },
      });
      return tx.user.create({
        data: {
          workspaceId: ws.id,
          email,
          fullName: input.fullName,
          passwordHash,
          role: 'OWNER',
        },
      });
    });

    return this.issueTokens(user);
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findFirst({ where: { email: email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    try {
      this.jwt.verify(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || 'flowforge-dev-refresh-secret-32chars-min',
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hash(refreshToken) },
      include: { user: true },
    });
    if (!record || record.revokedAt) {
      if (record) {
        await this.prisma.refreshToken.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new UnauthorizedException('Refresh session revoked or invalid');
    }

    await this.prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(record.user);
  }
}

const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(6) });
const RegisterSchema = z.object({
  workspaceName: z.string().min(2),
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('register')
  register(@Body(new ZodValidationPipe(RegisterSchema)) b: z.infer<typeof RegisterSchema>) {
    return this.authService.register(b);
  }

  @Post('login')
  login(@Body(new ZodValidationPipe(LoginSchema)) b: z.infer<typeof LoginSchema>) {
    return this.authService.login(b.email, b.password);
  }

  @Post('refresh')
  refresh(@Body() b: { refreshToken: string }) {
    return this.authService.refresh(b.refreshToken);
  }

  @UseGuards(AuthGuard)
  @Get('me')
  async me(@Req() req: { user: WorkspaceUser }) {
    const u = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
      include: { workspace: true },
    });
    return {
      id: u?.id,
      email: u?.email,
      fullName: u?.fullName,
      role: u?.role,
      workspace: u?.workspace,
    };
  }
}

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, RolesGuard],
  exports: [AuthService, AuthGuard, RolesGuard, JwtModule],
})
export class AuthModule {}
