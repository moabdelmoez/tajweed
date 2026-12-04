export async function assessTake({ model, heads, context, surah, ayah, reading, endedReason, completedByUser, interrupted, reference, calculate }) {
  const chapter = Number(surah);
  const verse = Number(ayah);
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > 114 || !Number.isInteger(verse) || verse < 1) {
    return { status: 'not-requested' };
  }
  if (reading !== 'hafs') return { status: 'different-reading' };
  if (!completedByUser || interrupted || ['background', 'hidden', 'interrupted', 'limit', 'error'].includes(endedReason)) {
    return { status: 'incomplete' };
  }
  if (!model?.calibration?.json || !model?.reference || !context || !heads) return { status: 'unavailable' };
  if (!reference) {
    await model.reference.fetch();
    reference = await model.reference.units(chapter, verse);
  }
  const value = await calculate({ heads, calibration: model.calibration.json, context, reference });
  return { status: 'ready', value };
}
