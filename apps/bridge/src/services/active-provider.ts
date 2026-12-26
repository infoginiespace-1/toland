import { config } from '../config';
import { whatsappService } from './whatsapp';
import { evolutionProvider } from '../providers/evolution';

export function isEvolutionMode(): boolean {
  return config.WHATSAPP_PROVIDER === 'evolution';
}

export function getActiveWhatsAppService() {
  return isEvolutionMode() ? evolutionProvider : whatsappService;
}
