import { Module } from '@nestjs/common'
import { MongooseModule } from '@nestjs/mongoose'
import { GatewayModule } from './gateway/gateway.module'
import { AuthModule } from './auth/auth.module'
import { UsersModule } from './users/users.module'
import { ThrottlerModule } from '@nestjs/throttler'
import { APP_GUARD } from '@nestjs/core/constants'
import { WebhookModule } from './webhook/webhook.module'
import {
  THROTTLERS,
  ThrottlerByIpGuard,
} from './auth/guards/throttle-by-ip.guard'
import { ScheduleModule } from '@nestjs/schedule'
import { BillingModule } from './billing/billing.module'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { BullModule } from '@nestjs/bull'
import { SupportModule } from './support/support.module'
import { AnalyticsModule } from './analytics/analytics.module'
import { NotificationsModule } from './notifications/notifications.module'
import { EventEmitterModule } from '@nestjs/event-emitter'
import { HealthModule } from './health/health.module'
import { DeviceLinksModule } from './device-links/device-links.module'
import { PaopaoController } from './paopao.controller'
import { Device, DeviceSchema } from './gateway/schemas/device.schema'
import { User, UserSchema } from './users/schemas/user.schema'
import { DeviceLink, DeviceLinkSchema } from './device-links/schemas/device-link.schema'
import { AppConnectionsModule } from './app-connections/app-connections.module'

@Module({
  imports: [
    MongooseModule.forRoot(process.env.MONGO_URI),
    MongooseModule.forFeature([
      { name: Device.name, schema: DeviceSchema },
      { name: User.name, schema: UserSchema },
      { name: DeviceLink.name, schema: DeviceLinkSchema },
    ]),
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    EventEmitterModule.forRoot(),
    ThrottlerModule.forRoot(THROTTLERS),
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        return {
          redis: configService.get('REDIS_URL'),
        }
      },
    }),
    AuthModule,
    UsersModule,
    GatewayModule,
    WebhookModule,
    BillingModule,
    SupportModule,
    AnalyticsModule,
    NotificationsModule,
    HealthModule,
    DeviceLinksModule,
    AppConnectionsModule,
  ],
  controllers: [PaopaoController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerByIpGuard,
    },
  ],
})
export class AppModule {}