/** While the website runs, look for due messages every minute. Vercel stops between visits, so there api/messages does it. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build' || process.env.VERCEL) return;
  const [{ createAdminClient }, { messageRound }, { senders }] = await Promise.all([
    import('./lib/supabase/admin'), import('./lib/messages/run'), import('./lib/messages/send')]);
  let busy = false;
  const round = async () => {
    if (busy) return;
    busy = true;
    try { await messageRound(createAdminClient(), senders()); }
    catch (error) { console.error('Messages will be tried again in a minute:', error instanceof Error ? error.message : error); }
    finally { busy = false; }
  };
  setTimeout(round, 5000).unref();
  setInterval(round, 60_000).unref();
}
