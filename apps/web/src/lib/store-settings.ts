import { createAdminClient } from '@/lib/supabase/admin';

export interface StoreSettings {
  announcement_text: string;
  free_shipping_threshold: number;
  shipping_charge: number;
  cod_enabled: boolean;
  support_whatsapp: string;
  show_discount_badge: boolean;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  announcement_text:
    'FREE EXPRESS SHIPPING OVER ₹999 • CASH ON DELIVERY AVAILABLE • 7-DAY SIZE EXCHANGE',
  free_shipping_threshold: 999,
  shipping_charge: 99,
  cod_enabled: true,
  support_whatsapp: '918797186001',
  show_discount_badge: true,
};

export async function getStoreSettings(): Promise<StoreSettings> {
  try {
    const adminDb = createAdminClient() as any;
    const { data, error } = await adminDb
      .from('erp_dynamic_modules')
      .select('data')
      .eq('module_key', 'store_settings')
      .maybeSingle();

    if (error || !data?.data) {
      return DEFAULT_STORE_SETTINGS;
    }

    return {
      ...DEFAULT_STORE_SETTINGS,
      ...(typeof data.data === 'object' ? data.data : {}),
    };
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}
