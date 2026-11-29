export interface SendResult {
  success: boolean;
  messageId?: string;
  rawMessage?: any;
  error?: string;
}

export interface WhatsAppProvider {
  name: string;
  sendMessage(phone: string, text: string, quoted?: any): Promise<SendResult>;
  sendPresence?(phone: string, presence: 'composing' | 'paused' | 'available' | 'unavailable'): Promise<void>;
  isConnected(): boolean;
}
