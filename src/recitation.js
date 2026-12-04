const setupErrors = new Set(['missing_key', 'invalid_key', 'server_rejected', 'sdk_too_old', 'runtime_unsupported']);

export function recorderErrorMessage(error) {
  if (setupErrors.has(error?.code)) {
    if (error.code === 'missing_key') {
      return { message: 'The recorder hasn’t been set up. You can still read and save your practice.', retry: false };
    }
    return { message: `${error.message} You can still read and save your practice.`, retry: false };
  }
  return { message: error?.message || 'Could not start the recorder.', retry: true };
}

export function createRecitationController({ key, createClient, onState = () => {} }) {
  let client;
  let model;
  let active = false;
  let currentSession;
  let cancelRequested = false;
  let wakeCancellation;
  let pendingCleanup;

  async function prepare() {
    onState('loading');
    try {
      if (!key) {
        const error = new Error('Set VITE_QURANLAB_KEY in the local development configuration.');
        error.code = 'missing_key';
        throw error;
      }
      client ??= await createClient({ key });
      await client.prefetch();
      model = await client.model();
      onState('ready');
    } catch (error) {
      onState('error', error);
      throw error;
    }
  }

  async function runSample() {
    const from = model?.sampleClips?.[0];
    if (!from) throw new Error('The model has no sample clip available.');
    if (active) throw new Error('A recitation is already in progress.');
    active = true;
    cancelRequested = false;
    const cancellation = new Promise(resolve => { wakeCancellation = resolve; });
    onState(pendingCleanup ? 'waiting' : 'sampling');
    let final = null;
    let endedReason = null;
    try {
      if (pendingCleanup) {
        await Promise.race([pendingCleanup, cancellation]);
        if (cancelRequested) { onState('ready'); return { cancelled: true }; }
        onState('sampling');
      }
      const beforeTake = await Promise.race([client.diagnose(), cancellation.then(() => null)]);
      if (cancelRequested) { onState('ready'); return { cancelled: true }; }
      const options = { from, pace: 'fast', backend: 'cpu' };
      if (beforeTake.context) options.context = beforeTake.context;
      options.onEvent = event => {
        if (event.type === 'ended') endedReason = event.reason;
      };
      const opening = model.listen(options);
      const session = await Promise.race([opening, cancellation.then(() => null)]);
      if (!session) {
        const cleanup = opening.then(lateSession => lateSession.cancel()).catch(() => {});
        pendingCleanup = cleanup;
        cleanup.finally(() => { if (pendingCleanup === cleanup) pendingCleanup = undefined; });
        onState('ready');
        return { cancelled: true };
      }
      currentSession = session;
      if (cancelRequested) await session.cancel();
      for await (const chunk of session.chunks) {
        if (chunk.decoded.isFinal) final = chunk.decoded;
      }
      if (cancelRequested) { onState('ready'); return { cancelled: true }; }
      await session.finish();
      const diagnosis = await client.diagnose();
      onState('complete');
      return { final, diagnosis, endedReason };
    } catch (error) {
      if (cancelRequested) { onState('ready'); return { cancelled: true }; }
      onState('error', error);
      throw error;
    } finally {
      wakeCancellation = undefined;
      currentSession = undefined;
      active = false;
    }
  }

  return {
    prepare,
    retry: () => model ? (onState('ready'), Promise.resolve()) : prepare(),
    prepared: () => ({ client, model }),
    runSample,
    async cancel() {
      if (!active) return;
      cancelRequested = true;
      wakeCancellation?.();
      if (currentSession) await currentSession.cancel();
    },
  };
}
