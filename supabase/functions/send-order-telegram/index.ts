import { createNotificationHandler } from './handler.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

Deno.serve(createNotificationHandler({
  secret: Deno.env.get('AMINA_NOTIFICATION_SECRET') ?? '',
  botToken: Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '',
  chatId: Deno.env.get('TELEGRAM_CHAT_ID') ?? '',
  fetch,
}));
