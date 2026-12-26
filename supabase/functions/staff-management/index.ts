import { staffHandler } from './handler.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

Deno.serve(staffHandler({
  url: Deno.env.get('SUPABASE_URL') ?? '',
  adminKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  publicKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  origins: (Deno.env.get('STAFF_APP_ORIGINS') ?? '').split(',').map((value) => value.trim()).filter(Boolean),
}));
