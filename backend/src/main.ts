import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: [
      process.env.FRONTEND_URL || 'http://localhost:3004',
      'http://localhost:3004',
      'http://127.0.0.1:3004',
    ],
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new GlobalExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('FlowForge AI Workflow Engine API')
    .setDescription('Visual DAG Orchestration, Human Approvals, Credentials Vault & n8n Bridge')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const doc = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, doc);

  const port = Number(process.env.PORT || 4004);
  await app.listen(port);
  console.log(`FlowForge AI API listening on http://127.0.0.1:${port}`);
}

bootstrap();
