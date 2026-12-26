import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('8080').transform((v) => parseInt(v, 10)),
  WHATSAPP_BRIDGE_SECRET: z.string().default('toland_bridge_secret_dev'),
  DATABASE_URL: z.string().default('postgresql://postgres.zgmsfnedrgthinykkgxk:TolandStaging2026%21Db%23Sec9@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require'),
  WHATSAPP_SESSION_ID: z.string().default('default'),
  WHATSAPP_PROVIDER: z.enum(['baileys', 'evolution']).default('baileys'),
  EVOLUTION_API_URL: z.string().optional(),
  EVOLUTION_API_KEY: z.string().optional(),
  EVOLUTION_INSTANCE_NAME: z.string().default('toland'),
  WHATSAPP_CLOUD_API_TOKEN: z.string().optional(),
  WHATSAPP_CLOUD_API_PHONE_NUMBER_ID: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GOOGLE_API_KEY: z.string().optional(),
  SELF_URL: z.string().default('https://toland-whatsapp-bridge.onrender.com'),
  WEB_APP_URL: z.string().default('https://toland-web.vercel.app'),
  SUPER_ADMIN_LAST10: z.string().default('8797186001'),
});

export const config = envSchema.parse(process.env);
